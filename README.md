# Fastest Top-10 Word Frequency Sprint in Node

[![make.fun · u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/huttey/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/huttey/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

Entry for the make.fun bounty: read the only file in the input directory,
count word frequencies, and write the ten most frequent words with their
counts, highest count first and ties in ascending lexicographic byte
order.

Approach (`main.ts`, Node standard library only): one byte scan over the
input buffer with no per-token string allocation for the common case.
Words of up to ten letters are packed exactly into a number (five bits
per letter, right-padded with zero digits), so numeric key order equals
lexicographic order; they are counted in a custom open-addressing hash
table over typed arrays. Longer words use a second table keyed by
offset and length into the input, with a sampled hash for spreading and
an exact byte comparison before any count is incremented, so hash
collisions cannot merge different words. Selection finds the
tenth-highest count, takes every word above it, and keeps only the ten
lexicographically smallest words tied at that count, avoiding a sort of
every distinct word.

Referral: https://make.fun/r/rsq9xkyh
