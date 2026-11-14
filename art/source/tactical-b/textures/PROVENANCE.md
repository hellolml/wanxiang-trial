# 草地贴图 meadow-albedo-v1

生成方式：本次使用内置 image_gen 工具生成，未调用外部 CLI。原始工具输出 PNG 为 1254×1254，未冒充 2K。

源文件：art/source/tactical-b/textures/meadow-albedo-v1.png
运行时文件：web-art-lab/public/textures/tactical-b/meadow-albedo-v1.png

完整提示词：

> Use case: stylized-concept. Asset type: production game terrain diffuse/albedo texture, one square seamlessly repeatable tile, intended for a real 3D military RTS meadow floor. Create a finely painted grass-and-earth surface matching a polished stylized tactical RTS: restrained olive and forest greens, soft ochre dry grass, scattered small grass blades and tiny dried leaf fragments, irregular patches of sparse grass exposing muted warm loam, lightly matted ground. Viewed straight down, orthographic, flat diffuse illumination, no directional shadows and no perspective. Each tile represents approximately 6 metres of actual ground, so grass blades and leaf fragments are very small and naturally grouped. High surface detail with coherent quiet areas, subtle color transitions, no noisy photorealistic grain. All four edges must tile seamlessly. No trees, no bushes, no large stones, no buildings, no roads, no units, no text, no UI, no border. Square 2048x2048 texture. Entire image is the continuous material surface; no scene render or material ball.

运行时每约 6 米重复一次，世界坐标采样在地面、岩顶和河岸之间连续。与程序草色混合，降低重复感；异步加载期间保留原材质，释放地图后不恢复已销毁纹理。
