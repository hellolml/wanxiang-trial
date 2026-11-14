"""Generate original short, quiet feedback sounds for the playable prototype."""
from pathlib import Path
import math
import random
import struct
import wave

ROOT = Path(__file__).resolve().parents[1]
DESTINATION = ROOT / 'game/assets/audio'
DESTINATION.mkdir(parents=True, exist_ok=True)
SAMPLE_RATE = 44100
PRESETS = {
    'attack': (0.16, 230, 85, 0.38),
    'hit': (0.13, 180, 60, 0.48),
    'block': (0.25, 1100, 700, 0.12),
    'hurt': (0.14, 140, 80, 0.22),
    'dash': (0.24, 540, 110, 0.40),
    'deploy': (0.28, 280, 560, 0.05),
    'lightning': (0.32, 1600, 260, 0.40),
    'pickup': (0.48, 650, 1300, 0.00),
}
for name, (duration, start_frequency, end_frequency, noise_amount) in PRESETS.items():
    rng = random.Random(name)
    samples = bytearray()
    phase = 0.0
    for index in range(int(SAMPLE_RATE * duration)):
        t = index / SAMPLE_RATE
        progress = t / duration
        frequency = start_frequency + (end_frequency - start_frequency) * progress
        if name == 'pickup':
            frequency = [659.25, 880.0, 1318.5][min(2, int(progress * 3))]
        phase += math.tau * frequency / SAMPLE_RATE
        envelope = min(1.0, t / 0.008) * math.exp(-4.0 * progress) * min(1.0, (duration - t) / 0.025)
        tone = math.sin(phase) * 0.7 + math.sin(phase * 1.5) * 0.2
        sound = ((1.0 - noise_amount) * tone + noise_amount * rng.uniform(-1, 1)) * envelope * 0.55
        samples.extend(struct.pack('<h', int(max(-1.0, min(1.0, sound)) * 32767)))
    with wave.open(str(DESTINATION / f'{name}.wav'), 'wb') as output:
        output.setnchannels(1)
        output.setsampwidth(2)
        output.setframerate(SAMPLE_RATE)
        output.writeframes(samples)
print(f'Generated {len(PRESETS)} original WAV sounds in {DESTINATION}')
