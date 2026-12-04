# Ethiopian gaming UX research

Public-facing pages were reviewed on 21 November 2026. No account was created, no OTP was requested, and no payment was made. These are interaction references only; A-Pay Play uses only A-Pay's own authentication, wallet, and payment APIs.

## Observed patterns

- Ethiopian Lottery Service separates lottery purchase, instant games, and results in its navigation. Its public lottery pages make ticket prices, number selection, and result lookup easy to discover. This suggests keeping game discovery and result history visible as distinct user tasks. [Ethio Lottery Service](https://www.ethiolottery.et/en) · [Results](https://www.ethiolottery.et/en/results)
- ELS FAQ and terms explain ticket purchase, payment completion, draw timing, and result verification. The useful product lesson is to show the entry fee, close time, participation status, and winner details before and after purchase. [FAQ](https://www.ethiolottery.et/en/faq) · [Terms and rules](https://www.ethiolottery.et/en/terms-rules)
- Ethio Bingo's public site presents the familiar 75-ball B-I-N-G-O columns, a free center, called balls, manual or automatic daubing, and named patterns. A card should therefore follow column number ranges and let players daub numbers after they are called. [Ethio Bingo](https://www.ethiobingo.com.et/)
- Ethio telecom publicly describes digital lottery access through Telebirr and USSD/SMS, indicating that mobile-first participation and familiar local payment channels matter. A-Pay Play retains A-Pay's existing wallet/deposit flow rather than connecting to another provider. [Ethio telecom announcement](https://www.ethiotelecom.et/ethio-telecom-and-national-lottery-administration-sign-a-strategic-partnership-agreement-to-market-digital-lottery-via-telebirr/5/)

## A-Pay Play changes guided by the review

- Keep Lucky Draws, Bingo, and personal activity as direct navigation choices.
- Surface ETB fee, prize, participant/ticket counts, schedule, and current draw status on the game cards.
- Show the latest Bingo ball and total balls called; refresh the game view frequently and daub only numbers the server has called.
- Generate 5×5 cards with the expected B (1–15), I (16–30), N (31–45), G (46–60), and O (61–75) columns and a free center.
- Announce Bingo balls automatically using server-side cryptographic randomness; keep backend claim validation and audit events authoritative.
- Keep wallet participation, deposits, and payouts on A-Pay's existing transaction infrastructure. The supplied +251 number is configured as the default receiver for both Telebirr and CBE Birr. Payer phone fields stay blank until users enter their own number.

The source pages describe their own products and do not establish independent verification of their security or performance claims. This document records observable UX patterns, not endorsements.
