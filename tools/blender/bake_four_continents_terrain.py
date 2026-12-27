"""
Offline Hydraulic + Thermal Erosion & PBR Map Baker for Four Continents ("沧溟四洲").
Run via:
  node web-art-lab/scripts/export-four-continents-base.mjs
  /Applications/Blender.app/Contents/MacOS/Blender --background --python tools/blender/bake_four_continents_terrain.py
Set CANGMING_BAKE_STAGE to a folder to preview all outputs before installing them.
"""
import json
import math
import os
import time
import numpy as np
import bpy

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
IN_DIR = os.path.join(ROOT, "work", "four-continents-bake")
OUT_TEX_DIR = os.path.join(ROOT, "web-art-lab", "public", "maps", "four-continents")
OUT_BLEND_DIR = os.path.join(ROOT, "art", "source", "four-continents")
if os.environ.get("CANGMING_BAKE_STAGE"):
    OUT_TEX_DIR = OUT_BLEND_DIR = os.path.abspath(os.environ["CANGMING_BAKE_STAGE"])
os.makedirs(OUT_TEX_DIR, exist_ok=True)
os.makedirs(OUT_BLEND_DIR, exist_ok=True)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0 + 1e-12), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def value_noise_2d(H, W, scale, seed):
    """Fast vectorized organic 2D value noise (eliminates sin/cos grid artifacts)."""
    rng = np.random.default_rng(seed)
    gh = max(2, int(math.ceil(H / scale)) + 2)
    gw = max(2, int(math.ceil(W / scale)) + 2)
    grid = rng.random((gh, gw), dtype=np.float32)
    ys = np.arange(H, dtype=np.float32) / scale
    xs = np.arange(W, dtype=np.float32) / scale
    iy = ys.astype(np.int32)[:, None]
    ix = xs.astype(np.int32)[None, :]
    fy = (ys - iy[:, 0])[:, None]
    fx = (xs - ix[0, :])[None, :]
    uy = fy * fy * (3.0 - 2.0 * fy)
    ux = fx * fx * (3.0 - 2.0 * fx)
    a = grid[iy, ix]
    b = grid[iy, ix + 1]
    c = grid[iy + 1, ix]
    d = grid[iy + 1, ix + 1]
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy


def fbm_2d(H, W, scales=(96.0, 44.0, 18.0, 7.0), seed=42):
    acc = np.zeros((H, W), dtype=np.float32)
    amp = 0.5
    norm = 0.0
    for i, sc in enumerate(scales):
        acc += value_noise_2d(H, W, sc, seed + i * 31) * amp
        norm += amp
        amp *= 0.5
    return acc / norm


def load_base_field():
    with open(os.path.join(IN_DIR, "base_meta.json"), "r", encoding="utf-8") as f:
        meta = json.load(f)
    w, h = meta["texW"], meta["texH"]
    height = np.fromfile(os.path.join(IN_DIR, "base_height.f32"), dtype=np.float32).reshape((h, w)).copy()
    natural_height = np.fromfile(os.path.join(IN_DIR, "base_natural_height.f32"), dtype=np.float32).reshape((h, w))
    m1 = np.fromfile(os.path.join(IN_DIR, "base_masks1.u8"), dtype=np.uint8).reshape((h, w, 4)).astype(np.float32) / 255.0
    m2 = np.fromfile(os.path.join(IN_DIR, "base_masks2.u8"), dtype=np.uint8).reshape((h, w, 4)).astype(np.float32) / 255.0
    return meta, height, natural_height, m1, m2


def smooth_field(field, radius):
    """Two separable box passes. Extend map edges, never wrap across the sea."""
    span = 2 * radius + 1
    for axis in (1, 0, 1, 0):
        pad = [(0, 0), (0, 0)]
        pad[axis] = (radius + 1, radius)
        sums = np.cumsum(np.pad(field, pad, mode="edge"), axis=axis, dtype=np.float64)
        if axis == 1:
            field = (sums[:, span:] - sums[:, :-span]) / span
        else:
            field = (sums[span:] - sums[:-span]) / span
    return field.astype(np.float32)


def sculpt_shelf(depth, macro, sediment, x, z):
    """Shape optical depth only. The coastline, game height and navigation stay fixed."""
    # The base field switches slope at six metres. Smooth this join and
    # round the corners where two of the island fields meet underwater.
    inner = smooth_field(depth, 5)
    outer = smooth_field(depth, 16)
    dz, dx = np.gradient(outer)
    exposure = (0.85 * dx + 0.53 * dz) / np.maximum(0.07, np.hypot(dx, dz))
    # Currents carry sand past headlands, forming staggered bars in the lee.
    # Two broad eddies bend the ripples gently instead of tracing the beach.
    drift = value_noise_2d(*depth.shape, 54.0, 1271)
    direction = x * 0.049 - z * 0.086 + drift * 6.5 + macro * 8.0
    bars = smoothstep(0.10, 0.97, np.sin(direction + sediment * 2.6))
    sand = smoothstep(0.31, 0.72, 0.48 * drift + 0.28 * macro + 0.24 * sediment - 0.16 * exposure)
    bed = 0.18 * depth + 0.39 * inner + 0.43 * outer
    bed += 1.65 + 1.35 * exposure + (sediment - 0.5) * 3.4
    bed -= sand * (2.25 + 2.65 * bars)
    # Keep the translucent swash untouched, and the fully opaque depths
    # over discarded underwater terrain at least four metres deep.
    fade = smoothstep(1.9, 6.5, depth) * (1.0 - smoothstep(16.7, 19.95, outer))
    return depth + (np.clip(bed, 4.05, 20.0) - depth) * fade


def run_hydraulic_erosion(height, protect, land_mask, ridge_mask, plateau_mask):
    """
    Vectorized particle-based hydraulic erosion (240,000 droplets: 120 batches x 2,000 droplets).
    Carves realistic alpine gullies, cliff runoff channels, and foothill alluvial fans while
    respecting gameplay protection masks (spawns, oil pads, bridges, plateau ramps/tops).
    """
    H, W = height.shape
    rng = np.random.default_rng(20261220)

    erodibility = (1.0 - protect) * smoothstep(0.46, 0.56, land_mask)
    # Stronger erosion on mountains & cliff slopes, gentler on flat plains
    erodibility *= (0.35 + 0.65 * np.clip(ridge_mask * 1.4 + (1.0 - np.abs(plateau_mask - 0.5) * 2.0) * 0.7, 0.0, 1.0))

    erosion_acc = np.zeros((H, W), dtype=np.float32)
    deposit_acc = np.zeros((H, W), dtype=np.float32)
    flow_acc = np.zeros((H, W), dtype=np.float32)

    # Pre-select land candidate pixels biased toward elevated terrain (mountains & plateau skirts)
    spawn_weight = (height > 1.2) & (protect < 0.85)
    ys_cand, xs_cand = np.nonzero(spawn_weight)
    elev_bias = np.clip(height[ys_cand, xs_cand] - 0.8, 0.2, 40.0)
    elev_prob = elev_bias / elev_bias.sum()

    batches = 120
    batch_size = 2000
    max_steps = 52

    inertia = 0.28
    capacity_factor = 4.6
    min_capacity = 0.02
    erode_speed = 0.28
    deposit_speed = 0.25
    evaporate = 0.022
    gravity = 4.5

    for _ in range(batches):
        pick = rng.choice(len(xs_cand), size=batch_size, replace=True, p=elev_prob)
        px = xs_cand[pick].astype(np.float32) + rng.random(batch_size, dtype=np.float32)
        py = ys_cand[pick].astype(np.float32) + rng.random(batch_size, dtype=np.float32)
        dx = np.zeros(batch_size, dtype=np.float32)
        dy = np.zeros(batch_size, dtype=np.float32)
        vel = np.ones(batch_size, dtype=np.float32)
        water = np.ones(batch_size, dtype=np.float32)
        sediment = np.zeros(batch_size, dtype=np.float32)
        alive = np.ones(batch_size, dtype=bool)

        for _step in range(max_steps):
            idx = np.nonzero(alive)[0]
            if idx.size == 0:
                break

            x = px[idx]
            y = py[idx]
            ix = x.astype(np.int32)
            iy = y.astype(np.int32)
            oob = (ix < 2) | (ix >= W - 3) | (iy < 2) | (iy >= H - 3)
            if np.any(oob):
                alive[idx[oob]] = False
                keep = ~oob
                idx = idx[keep]
                if idx.size == 0:
                    break
                x, y, ix, iy = x[keep], y[keep], ix[keep], iy[keep]

            fx = x - ix
            fy = y - iy

            h00 = height[iy, ix]
            h10 = height[iy, ix + 1]
            h01 = height[iy + 1, ix]
            h11 = height[iy + 1, ix + 1]

            gx = (h10 - h00) * (1.0 - fy) + (h11 - h01) * fy
            gy = (h01 - h00) * (1.0 - fx) + (h11 - h10) * fx
            h_old = (h00 * (1.0 - fx) + h10 * fx) * (1.0 - fy) + (h01 * (1.0 - fx) + h11 * fx) * fy

            # Stop droplets once they reach sea level
            in_sea = h_old < 0.05
            if np.any(in_sea):
                alive[idx[in_sea]] = False
                keep = ~in_sea
                idx = idx[keep]
                if idx.size == 0:
                    break
                x, y, ix, iy = x[keep], y[keep], ix[keep], iy[keep]
                fx, fy, gx, gy, h_old = fx[keep], fy[keep], gx[keep], gy[keep], h_old[keep]

            ndx = dx[idx] * inertia - gx * (1.0 - inertia)
            ndy = dy[idx] * inertia - gy * (1.0 - inertia)
            norm = np.hypot(ndx, ndy)
            flat = norm < 1e-5
            if np.any(flat):
                ang = rng.random(int(flat.sum()), dtype=np.float32) * (2.0 * math.pi)
                ndx[flat] = np.cos(ang)
                ndy[flat] = np.sin(ang)
                norm[flat] = 1.0
            ndx /= norm
            ndy /= norm

            nx = x + ndx
            ny = y + ndy
            nix = np.clip(nx.astype(np.int32), 1, W - 2)
            niy = np.clip(ny.astype(np.int32), 1, H - 2)
            nfx = nx - nix
            nfy = ny - niy
            h_new = (
                (height[niy, nix] * (1.0 - nfx) + height[niy, nix + 1] * nfx) * (1.0 - nfy)
                + (height[niy + 1, nix] * (1.0 - nfx) + height[niy + 1, nix + 1] * nfx) * nfy
            )

            dh = h_new - h_old
            cap = np.maximum(-dh * vel[idx] * water[idx] * capacity_factor, min_capacity)

            erode_mask = erodibility[iy, ix]
            sed = sediment[idx]
            over = (sed > cap) | (dh > 0.0)

            delta_h = np.zeros_like(dh)
            if np.any(over):
                dep = np.where(dh[over] > 0.0, np.minimum(dh[over], sed[over]), (sed[over] - cap[over]) * deposit_speed)
                dep *= erode_mask[over]
                sed[over] -= dep
                delta_h[over] = dep
                np.add.at(deposit_acc, (iy[over], ix[over]), dep)

            under = ~over
            if np.any(under):
                ero = np.minimum((cap[under] - sed[under]) * erode_speed, -dh[under] * 0.92)
                ero *= erode_mask[under]
                sed[under] += ero
                delta_h[under] = -ero
                np.add.at(erosion_acc, (iy[under], ix[under]), ero)

            # Distribute height change smoothly over 2x2 cell footprint
            w00 = (1.0 - fx) * (1.0 - fy)
            w10 = fx * (1.0 - fy)
            w01 = (1.0 - fx) * fy
            w11 = fx * fy
            np.add.at(height, (iy, ix), delta_h * w00)
            np.add.at(height, (iy, ix + 1), delta_h * w10)
            np.add.at(height, (iy + 1, ix), delta_h * w01)
            np.add.at(height, (iy + 1, ix + 1), delta_h * w11)
            np.add.at(flow_acc, (iy, ix), water[idx] * 0.06)

            px[idx] = nx
            py[idx] = ny
            dx[idx] = ndx
            dy[idx] = ndy
            sediment[idx] = sed
            vel[idx] = np.sqrt(np.maximum(0.05, vel[idx] * vel[idx] + np.maximum(-dh, 0.0) * gravity))
            water[idx] *= (1.0 - evaporate)

    return erosion_acc, deposit_acc, flow_acc


def run_thermal_erosion(height, protect, land_mask, iterations=14):
    """Thermal talus relaxation: softens unstable cliff lips into natural scree aprons."""
    talus_acc = np.zeros_like(height)
    max_slope = 1.65  # metres per 1.5m pixel (~48 deg)
    rate = 0.24
    movable = (1.0 - protect) * smoothstep(0.46, 0.54, land_mask)

    for _ in range(iterations):
        padded = np.pad(height, 1, mode="edge")
        diffs = [
            height - padded[:-2, 1:-1],   # N
            height - padded[2:, 1:-1],    # S
            height - padded[1:-1, :-2],   # W
            height - padded[1:-1, 2:],    # E
        ]
        excess = [np.maximum(0.0, d - max_slope) for d in diffs]
        total_ex = excess[0] + excess[1] + excess[2] + excess[3]
        move = total_ex * (rate * 0.25) * movable
        height -= move
        talus_acc += move

        # Deposit into downhill neighbors
        for idx_dir, ex in enumerate(excess):
            share = np.where(total_ex > 1e-6, move * (ex / (total_ex + 1e-6)), 0.0)
            if idx_dir == 0:
                height[:-1, :] += share[1:, :]
            elif idx_dir == 1:
                height[1:, :] += share[:-1, :]
            elif idx_dir == 2:
                height[:, :-1] += share[:, 1:]
            else:
                height[:, 1:] += share[:, :-1]
    return talus_acc


def compute_horizon_ao(height, step_m):
    """8-direction horizon-based ambient occlusion for rich alpine valley depth."""
    H, W = height.shape
    dirs = [(1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, 1), (1, -1), (-1, -1)]
    radii = [2, 4, 7, 11, 17, 25]
    occ = np.zeros((H, W), dtype=np.float32)

    ys = np.arange(H)[:, None]
    xs = np.arange(W)[None, :]
    for dx, dy in dirs:
        d_scale = math.hypot(dx, dy) * step_m
        max_sin = np.zeros((H, W), dtype=np.float32)
        for r in radii:
            sx = np.clip(xs + dx * r, 0, W - 1)
            sy = np.clip(ys + dy * r, 0, H - 1)
            dh = height[sy, sx] - height
            dist = r * d_scale
            sin_a = dh / np.hypot(dh, dist)
            max_sin = np.maximum(max_sin, np.maximum(0.0, sin_a))
        occ += max_sin

    ao = 1.0 - (occ / len(dirs)) * 0.78
    return np.clip(ao, 0.36, 1.0)


def save_blender_png(filepath, rgba_float, is_srgb=False):
    H, W, _ = rgba_float.shape
    name = os.path.basename(filepath)
    if name in bpy.data.images:
        bpy.data.images.remove(bpy.data.images[name])
    img = bpy.data.images.new(name=name, width=W, height=H, alpha=True, float_buffer=False)
    # Keep Non-Color when saving pre-encoded sRGB or data pixels so Blender does not apply
    # a second Linear->sRGB gamma lift that washes out the albedo.
    img.colorspace_settings.name = "Non-Color"
    flipped = np.flipud(np.clip(rgba_float, 0.0, 1.0)).astype(np.float32)
    img.pixels.foreach_set(flipped.ravel())
    img.filepath_raw = filepath
    img.file_format = "PNG"
    img.save()
    return img


def build_and_save_blend(meta, height, albedo_img, normal_img):
    """Build a half-resolution terrain mesh with vertices at the source texel centres."""
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # Re-create packed/linked images in fresh scene
    albedo_path = os.path.join(OUT_TEX_DIR, "albedo.png")
    normal_path = os.path.join(OUT_TEX_DIR, "normal.png")

    H, W = height.shape
    sub_h = height.reshape(H // 2, 2, W // 2, 2).mean(axis=(1, 3))
    sh, sw = sub_h.shape

    u_coords = (np.arange(sw, dtype=np.float32) + 0.5) / sw
    v_coords = 1 - (np.arange(sh, dtype=np.float32) + 0.5) / sh
    xs = meta["minX"] + u_coords * meta["width"]
    zs = meta["minZ"] + (1 - v_coords) * meta["depth"]
    grid_x, grid_z = np.meshgrid(xs, zs)
    # Blender Z-up: X=x, Y=-z, Z=height
    verts = np.stack([grid_x, -grid_z, sub_h], axis=-1).reshape(-1, 3)

    r_idx = np.arange(sh - 1, dtype=np.int32)[:, None]
    c_idx = np.arange(sw - 1, dtype=np.int32)[None, :]
    v0 = r_idx * sw + c_idx
    v1 = v0 + 1
    v2 = v0 + sw + 1
    v3 = v0 + sw
    faces = np.stack([v0, v3, v2, v1], axis=-1).reshape(-1, 4)

    mesh = bpy.data.meshes.new("FourContinentsErodedMesh")
    mesh.from_pydata(verts.tolist(), [], faces.tolist())
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))

    # Add UV layer aligned with baked textures
    uv_layer = mesh.uv_layers.new(name="UVMap")
    ug, vg = np.meshgrid(u_coords, v_coords)
    uv_flat = np.stack([ug, vg], axis=-1).reshape(-1, 2)
    loop_verts = np.empty(len(mesh.loops), dtype=np.int32)
    mesh.loops.foreach_get("vertex_index", loop_verts)
    uv_layer.data.foreach_set("uv", uv_flat[loop_verts].ravel())
    mesh.update()

    obj = bpy.data.objects.new("FourContinentsTerrain", mesh)
    bpy.context.scene.collection.objects.link(obj)

    mat = bpy.data.materials.new("FourContinentsPBR")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = 0.88

    tex_albedo = nt.nodes.new("ShaderNodeTexImage")
    tex_albedo.image = bpy.data.images.load(albedo_path)
    tex_albedo.image.colorspace_settings.name = "sRGB"
    nt.links.new(tex_albedo.outputs["Color"], bsdf.inputs["Base Color"])

    tex_norm = nt.nodes.new("ShaderNodeTexImage")
    tex_norm.image = bpy.data.images.load(normal_path)
    tex_norm.image.colorspace_settings.name = "Non-Color"
    norm_node = nt.nodes.new("ShaderNodeNormalMap")
    norm_node.inputs["Strength"].default_value = 1.4
    nt.links.new(tex_norm.outputs["Color"], norm_node.inputs["Color"])
    nt.links.new(norm_node.outputs["Normal"], bsdf.inputs["Normal"])

    obj.data.materials.append(mat)
    tex_albedo.image.pack()
    tex_norm.image.pack()

    blend_path = os.path.join(OUT_BLEND_DIR, "four_continents_terrain_v2.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    return blend_path


def main():
    t0 = time.time()
    meta, height, natural_height, m1, m2 = load_base_field()
    H, W = height.shape
    step_x = meta["width"] / W
    step_z = meta["depth"] / H

    protect = m1[:, :, 0]
    plateau_mask = m1[:, :, 1]
    ridge_mask = m1[:, :, 2]
    forest_mask = m1[:, :, 3]

    snow_mask = m2[:, :, 0]
    stream_mask = m2[:, :, 1]
    land_mask = m2[:, :, 3]

    print(f"[bake] Loaded {W}x{H} base field. Running 240,000-droplet hydraulic erosion...")
    t1 = time.time()
    base = height.copy()
    erosion_acc, deposit_acc, flow_acc = run_hydraulic_erosion(height, protect, land_mask, ridge_mask, plateau_mask)
    print(f"[bake] Hydraulic erosion done in {time.time() - t1:.2f}s")

    t2 = time.time()
    talus_acc = run_thermal_erosion(height, protect, land_mask, iterations=14)
    print(f"[bake] Thermal erosion done in {time.time() - t2:.2f}s")

    t3 = time.time()
    # Concentrated flows can punch through an entire headland. Keep roads,
    # beaches and buildable flats registered to the game height field.
    relief = np.maximum(ridge_mask, 1.0 - np.abs(plateau_mask * 2.0 - 1.0))
    limit = (1.0 - protect) * (0.04 + 6.0 * relief) * smoothstep(0.1, 2.4, base)
    height = base + np.clip(height - base, -limit, limit)
    ao = compute_horizon_ao(height, (step_x + step_z) * 0.5)
    print(f"[bake] 8-dir Horizon AO done in {time.time() - t3:.2f}s")

    # Compute pixel-accurate gradients & tangent-space normals
    dHdz, dHdx = np.gradient(height, step_z, step_x)
    slope_mag = np.hypot(dHdx, dHdz)

    # Organic multi-octave noise for natural grassland/rock variation (zero grid artifacts)
    macro = fbm_2d(H, W, scales=(120.0, 56.0, 24.0), seed=101)
    fine = fbm_2d(H, W, scales=(16.0, 7.0, 3.2), seed=307)
    micro = (fine - 0.5) * 0.24 * np.clip(slope_mag, 0.0, 2.0)

    nx = -(dHdx + micro)
    ny = np.ones_like(nx)
    nz = -(dHdz - micro * 0.85)
    inv_l = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    nx *= inv_l
    ny *= inv_l
    nz *= inv_l

    normal_rgba = np.ones((H, W, 4), dtype=np.float32)
    normal_rgba[:, :, 0] = nx * 0.5 + 0.5
    normal_rgba[:, :, 1] = (-nz) * 0.5 + 0.5
    normal_rgba[:, :, 2] = ny * 0.5 + 0.5

    # Normalize erosion channels for physically motivated shading
    ero_n = np.clip(erosion_acc / (np.percentile(erosion_acc[erosion_acc > 0], 96) + 1e-5), 0.0, 1.0) if np.any(erosion_acc > 0) else np.zeros_like(height)
    dep_n = np.clip(deposit_acc / (np.percentile(deposit_acc[deposit_acc > 0], 96) + 1e-5), 0.0, 1.0) if np.any(deposit_acc > 0) else np.zeros_like(height)
    flow_n = np.clip(flow_acc / (np.percentile(flow_acc[flow_acc > 0], 97) + 1e-5), 0.0, 1.0) if np.any(flow_acc > 0) else np.zeros_like(height)
    talus_n = np.clip(talus_acc / (np.percentile(talus_acc[talus_acc > 0], 95) + 1e-5), 0.0, 1.0) if np.any(talus_acc > 0) else np.zeros_like(height)

    def rgb(hex_s):
        h_s = hex_s.lstrip("#")
        return np.array([int(h_s[0:2], 16), int(h_s[2:4], 16), int(h_s[4:6], 16)], dtype=np.float32) / 255.0

    def lerp3(a, b, t):
        tt = t[:, :, None]
        return a * (1.0 - tt) + b * tt

    col = lerp3(rgb("#647f42"), rgb("#869c56"), smoothstep(0.24, 0.76, macro))
    col = lerp3(col, rgb("#a3ae68"), smoothstep(0.52, 0.86, macro * 0.68 + fine * 0.32) * 0.48)

    # Bright sunlit T1 mesa top grass
    col = lerp3(col, rgb("#93a65f"), smoothstep(0.74, 0.96, plateau_mask) * 0.58)

    # Mossy pockets, sun-bleached grass, and small areas of exposed earth.
    mottling = fbm_2d(H, W, scales=(8.0, 4.0, 2.0), seed=410)
    col = lerp3(col, rgb("#516e40"), smoothstep(0.54, 0.83, fine * 0.63 + mottling * 0.37) * 0.72)
    col = lerp3(col, rgb("#bba66f"), smoothstep(0.58, 0.86, (1.0-fine) * 0.65 + mottling * 0.35) * 0.65)
    col *= (0.91 + mottling[:, :, None] * 0.18)

    # Alluvial fan warm sediment & scree at mountain/cliff bases
    col = lerp3(col, rgb("#9d9171"), smoothstep(0.14, 0.78, dep_n * 0.75 + talus_n * 0.68) * 0.65)

    # Interrupted debris fans extend downslope from the mesas. Exclude the
    # road cuts and build aprons; the directional wash changes colour only.
    rim = smooth_field(plateau_mask, 11)
    fan = smoothstep(.02, .36, rim + (fine-.5)*.18) * smoothstep(.93, .26, plateau_mask)
    fan *= smoothstep(.40, .69, .54*fine + .33*macro + .13*mottling)
    fan *= smoothstep(1.12, 2.14, height) * (1.0-protect)
    gravel = lerp3(rgb("#665e52"), rgb("#b4a98c"), np.clip(mottling*1.6-.3, 0, 1))
    col = lerp3(col, gravel, fan*.93)

    # Coastal creamy white sand beaches (scaled for 4km theater)
    beach_w = 2.0 + (1.0 - np.clip(slope_mag * 1.5, 0.0, 0.65)) * 0.55
    beach_t = (1.0 - smoothstep(0.28, beach_w, height + (fine - 0.5) * 0.55)) * smoothstep(-0.68, -0.05, height)
    sand_col = lerp3(rgb("#cec292"), rgb("#efe5be"), smoothstep(0.0, 0.95, height))
    col = lerp3(col, sand_col, beach_t * 0.97)

    # Lush forest canopy floor shadow
    col = lerp3(col, rgb("#2a4824"), np.clip(forest_mask * 0.50, 0.0, 0.52) * smoothstep(0.55, 2.35, height))

    # Dark wet mineral staining inside steep mountain erosion channels (no painted blue lines on plains)
    gully_stain = smoothstep(0.22, 0.82, flow_n) * smoothstep(0.18, 0.55, slope_mag) * (height > 4.0)
    col = lerp3(col, rgb("#484843"), gully_stain * 0.64)

    # Steep granite stratified cliffs & eroded gullies
    cliff_t = smoothstep(0.24, 0.70, slope_mag)
    strata = 0.5 + 0.5 * np.sin(height * 0.85 + fine * 2.4)
    cliff_col = lerp3(rgb("#57554d"), rgb("#9d9484"), strata * 0.68 + fine * 0.32)
    col = lerp3(col, cliff_col, cliff_t * 0.96)

    # Eroded bedrock exposed inside hydraulic mountain gullies
    gully_rock = smoothstep(0.18, 0.82, ero_n) * np.clip(ridge_mask * 1.2 + cliff_t, 0.0, 1.0)
    col = lerp3(col, rgb("#7a756b"), gully_rock * 0.85)

    # Alpine ridges & warm sunlit weathered rock crests
    mtn_col = lerp3(rgb("#616059"), rgb("#b2a99a"), smoothstep(0.25, 0.85, fine * 0.4 + (1.0 - ero_n) * 0.6))
    col = lerp3(col, mtn_col, smoothstep(0.12, 0.48, ridge_mask) * 0.88)

    # Northern snow cape + alpine high-peak snow
    peak_snow = smoothstep(32.0, 52.0, height) * smoothstep(0.85, 0.20, slope_mag) * 0.92
    snow_t = np.clip(snow_mask + peak_snow, 0.0, 1.0)
    col = lerp3(col, rgb("#e9f0f5"), snow_t * 0.96)

    # Use the continuous seabed below the entire artificial apron for both
    # depth and refracted colour. The separate Island mesh supplies the deck.
    # RG retains the original terrain heights; blue carries the sculpted shelf.
    water_depth = np.maximum(0.0, meta["waterLevel"] - natural_height)
    underwater = water_depth > 0.08

    # Sand waves, broken rock shelves and grass beds. Bake at the texel scale
    # (~2.67 m), leaving finer caustics and moving light to the water shader.
    sed = fbm_2d(H, W, scales=(33.0, 12.0, 4.3, 1.7), seed=617)
    grain = fbm_2d(H, W, scales=(3.5, 1.6), seed=732)
    z = np.arange(H, dtype=np.float32)[:, None]
    x = np.arange(W, dtype=np.float32)[None, :]
    water_depth = sculpt_shelf(water_depth, macro, sed, x, z)
    # Oblong patches of sand waves turn and break as the current meets the
    # bank. Fade them locally rather than striping the whole coast in parallel.
    drift = smoothstep(0.35, 0.66, macro * 0.6 + fine * 0.4)
    ebb = np.sin(x * 0.31 + z * 1.10 + sed * 12 + fine * 6 + water_depth * 3.1)
    flood = np.sin(x * 1.27 - z * 0.48 + macro * 20 + mottling * 3 - water_depth * 2.2)
    ripples = (drift * ebb + (1 - drift) * flood) * smoothstep(0.22, 0.67, mottling)
    shoal = smoothstep(0.3, 1.8, water_depth) * (1 - smoothstep(6, 11, water_depth))
    bed_z, bed_x = np.gradient(water_depth, step_z, step_x)
    scarp = smoothstep(0.08, 0.36, np.hypot(bed_x, bed_z))
    reef = smoothstep(0.57, 0.74, 0.42 * fine + 0.34 * sed + 0.24 * grain + scarp * 0.13)
    grass = smoothstep(0.55, 0.71, 0.45 * (1 - sed) + 0.35 * mottling + 0.20 * grain)
    sand = lerp3(rgb("#aeaa82"), rgb("#e9daa9"), smoothstep(0.14, 0.79, fine))
    sand *= (1 + shoal * (ripples * 0.072 + (grain - 0.5) * 0.24))[:, :, None]
    bed_col = lerp3(sand, rgb("#3c6747"), shoal * grass * (1 - scarp) * 0.88)
    stone = lerp3(rgb("#223c38"), rgb("#817c64"), smoothstep(0.18, 0.83, grain))
    bed_col = lerp3(bed_col, stone, shoal * reef)
    bed_col = lerp3(bed_col, rgb("#397278"), smoothstep(1.3, 10.0, water_depth) * 0.82)
    bed_col = lerp3(bed_col, rgb("#092336"), smoothstep(6.0, 17.0, water_depth))
    col = np.where(underwater[:, :, None], bed_col, col)

    # Apply 8-direction Horizon AO + subtle micro texture
    ao_shade = np.where(underwater, 1.0, ao * (0.95 + fine * 0.10))
    col = np.clip(col * ao_shade[:, :, None], 0.0, 1.0)

    albedo_rgba = np.ones((H, W, 4), dtype=np.float32)
    albedo_rgba[:, :, :3] = col

    # Encode 16-bit height + water depth (normalized over 0..20m) into height-depth.png (Alpha=1.0)
    min_h = float(np.min(height))
    max_h = float(np.max(height))
    h_norm = np.clip((height - min_h) / (max_h - min_h + 1e-6), 0.0, 1.0)
    h_u16 = np.round(h_norm * 65535.0).astype(np.uint16)

    hd_rgba = np.ones((H, W, 4), dtype=np.float32)
    hd_rgba[:, :, 0] = ((h_u16 >> 8) & 0xFF).astype(np.float32) / 255.0
    hd_rgba[:, :, 1] = (h_u16 & 0xFF).astype(np.float32) / 255.0
    hd_rgba[:, :, 2] = np.clip(water_depth / 20.0, 0.0, 1.0)
    hd_rgba[:, :, 3] = 1.0

    albedo_path = os.path.join(OUT_TEX_DIR, "albedo.png")
    normal_path = os.path.join(OUT_TEX_DIR, "normal.png")
    hd_path = os.path.join(OUT_TEX_DIR, "height-depth.png")

    albedo_img = save_blender_png(albedo_path, albedo_rgba, is_srgb=True)
    normal_img = save_blender_png(normal_path, normal_rgba, is_srgb=False)
    save_blender_png(hd_path, hd_rgba, is_srgb=False)

    out_meta = {
        "version": 2,
        "texW": W,
        "texH": H,
        "width": meta["width"],
        "depth": meta["depth"],
        "minX": meta["minX"],
        "minZ": meta["minZ"],
        "minHeight": round(min_h, 4),
        "maxHeight": round(max_h, 4),
        "droplets": 240000,
        "thermalIterations": 14,
        "aoDirections": 8,
    }
    with open(os.path.join(OUT_TEX_DIR, "meta.json"), "w", encoding="utf-8") as f:
        json.dump(out_meta, f, indent=2)

    preview = np.where(underwater, meta["waterLevel"] - water_depth, height)
    blend_path = build_and_save_blend(meta, preview, albedo_img, normal_img)
    print(
        f"[bake] Finished in {time.time() - t0:.2f}s | H=[{min_h:.2f}, {max_h:.2f}] | "
        f"textures -> {OUT_TEX_DIR} | blend -> {blend_path}"
    )


if __name__ == "__main__":
    main()
