# Weapon sound rebuild · 2026-10-05

Runtime is an edited sound design, not a recording of the fictional in-game tank.

- `ppsh_P_22P.ogg`: Still North Media Free Firearm Sound Library, CC0-1.0. Retrieved from PanderMusubi's mirror, commit e58b20e350765ebc3e0c54e80cf6b285fb28e470. https://github.com/PanderMusubi/sound-effects-library-weapons — mirror LICENSE saved alongside source. A single report excerpt supplies light ballistic fire.
- `shot_01/02/03.ogg`, `cannon_01/02/03.ogg`, `fw_01.ogg`: rubberduck, 25 CC0 bang / firework SFX. https://opengameart.org/content/25-cc0-bang-firework-sfx (CC0). These are recorded fireworks, NOT tank or artillery field recordings; used as pressure report/body/impact source layers.

Sources retained unmodified. Excerpts are mono 24kHz signed 16-bit, onset cropped, high-pass/DC filtered, boundary faded and peak normalized. `excerpts.json` records source hashes and offsets; `web-art-lab/scripts/build-recorded-audio.py` rebuilds the runtime base64 PCM bank. Runtime adds short reflections and noise body, small variation and differing source/rate/envelopes. Energy, flame and rocket thrust use original broadband procedural textures. No copyrighted game rips, external API or microphone.

Research: BOOM Tactical Guns (mechanism/report/tail) https://www.boomlibrary.com/sound-effects/tactical-guns/ ; sound designer interview on layers https://www.asoundeffect.com/designing-intervention-a-hard-hitting-tactical-weapon-sfx-library/ .
