#!/usr/bin/env python3
"""
random_names.py

Generate random "words" by alternating a consonant phoneme and a vowel phoneme
for a randomly chosen number of vowel slots, and randomly choosing whether the
result ends with a consonant.
"""

from __future__ import annotations

import random
from dataclasses import dataclass
from typing import Dict, List


# General American-ish consonant phonemes (24)
CONSONANTS: List[str] = [
    "p", "b", "t", "d", "k", "g",
    "tʃ", "dʒ",
    "f", "v", "θ", "ð", "s", "z", "ʃ", "ʒ", "h",
    "m", "n", "ŋ",
    "l", "ɹ", "j", "w",
]

# General American-ish vowel phonemes
VOWELS: List[str] = [
    "i",   # fleece
    "ɪ",   # kit
    "eɪ",  # face
    "ɛ",   # dress
    "æ",   # trap
    "ɑ",   # lot
    "ɔ",   # thought
    "oʊ",  # goat
    "ʊ",   # foot
    "u",   # goose
    "ʌ",   # strut
    "ə",   # schwa
    "ɝ",   # nurse
    "ɚ",   # r-colored schwa
    "aɪ",  # price
    "aʊ",  # mouth
    "ɔɪ",  # choice
]

IPA_TO_SPELLING: Dict[str, str] = {
    # consonants
    "p": "p", "b": "b", "t": "t", "d": "d", "k": "k", "g": "g",
    "tʃ": "ch", "dʒ": "j",
    "f": "f", "v": "v", "θ": "th", "ð": "th", "s": "s", "z": "z",
    "ʃ": "sh", "ʒ": "zh", "h": "h",
    "m": "m", "n": "n", "ŋ": "ng",
    "l": "l", "ɹ": "r", "j": "y", "w": "w",
    # vowels
    "i": "ee", "ɪ": "i", "eɪ": "ay", "ɛ": "e", "æ": "a",
    "ɑ": "ah", "ɔ": "aw", "oʊ": "oh", "ʊ": "oo", "u": "oo",
    "ʌ": "u", "ə": "uh", "ɝ": "er", "ɚ": "er",
    "aɪ": "ai", "aʊ": "ow", "ɔɪ": "oy",
}


@dataclass(frozen=True)
class WordSpec:
    min_vowels: int = 1
    max_vowels: int = 4
    end_with_consonant_probability: float = 0.5
    seed: int | None = None


def make_word(spec: WordSpec) -> List[str]:
    if spec.min_vowels < 1 or spec.max_vowels < spec.min_vowels:
        raise ValueError("min_vowels must be >= 1 and max_vowels must be >= min_vowels")

    n_vowels = random.randint(spec.min_vowels, spec.max_vowels)
    ends_with_c = random.random() < spec.end_with_consonant_probability

    phonemes: List[str] = []
    for i in range(n_vowels):
        phonemes.append(random.choice(CONSONANTS))
        phonemes.append(random.choice(VOWELS))

    if ends_with_c:
        phonemes.append(random.choice(CONSONANTS))

    return phonemes


def to_spelling(phonemes: List[str]) -> str:
    return "".join(IPA_TO_SPELLING.get(p, p) for p in phonemes)


def generate_random_word() -> str:
    double_vowel = random.choice([True, False])
    if double_vowel:
        spec = WordSpec(min_vowels=2, max_vowels=2, end_with_consonant_probability=0.025)
    else:
        spec = WordSpec(min_vowels=1, max_vowels=1, end_with_consonant_probability=0.975)
    phonemes = make_word(spec)
    spelling = to_spelling(phonemes)
    return spelling.capitalize()


def generate_random_words(count: int):
    return [generate_random_word() for _ in range(count)]
