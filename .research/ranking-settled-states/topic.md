# Ranking the settled states that meet the same criteria (December 2026)

## Question

Should the lattice model put a preference order on the settled states that meet one set of
criteria, instead of only recording which one a run chose? If it should, which order, and
does the ranking stay outside the confluence claim or change it?

Raised in [cyber-truss#61](https://github.com/cyberuni/cyber-truss/issues/61), out of P5 of
the [MCDT research](../monotone-co-design/conclusion.md).

## Scope

In scope:
- Candidate orders on settled states, each tested for whether a run can apply it without
  the order of the run picking the winner.
- Whether a ranking sits inside or outside the confluence claim.
- How MCDT and quantale-enriched co-design handle the choice among minimal solutions.

Out of scope:
- Implementing ranking in `truss`.
- Moving the confluence claim from criteria to states.

## Source angles

- Censi 2015, *A Mathematical Theory of Co-Design*, arXiv:1512.08055.
- Riess, Huang, Klawonn, Zardini, Hale 2026, *Quantale-Enriched Co-Design*, arXiv:2603.29921.
- Project pages: Join ("Not over states"), Confluence, Canonical execution ("Order is not
  controlled", "The run ledger schedules, it does not decide", "Cycles must come to rest").
- `docs/backlog.md`, *Settled: do not re-derive*. No entry there covers ranking states.
