# Ranking the settled states that meet the same criteria

## Last updated

December 2026

## Question

Should the lattice model put a preference order on the settled states that meet one set of
criteria, instead of only recording which one a run chose?
([cyber-truss#61](https://github.com/cyberuni/cyber-truss/issues/61))

## Verdict

**Do not add a preference order on settled states.** A run never holds the set of states it
would rank. It holds one, the state its own order produced. A ranking applied inside a run
would choose from a pool that the order of the run filled. That moves the arbitrary choice
from *which state* to *which pool*, and the order the runs finish in still picks the winner.
The issue's own note names this condition. No candidate order meets it.

The choice is already principled in the one sense the model claims: it is recorded, not left
to timing. Where a difference between settled states does matter, the model already has the
mechanism. The Confluence page says that difference "is a criterion nobody had stated", and
adding it starts the next iteration. Every candidate order worth keeping fits that route
better than it fits a ranking.

**A ranking stays outside the confluence claim.** The claim is that the route does not change
which criteria the result meets, and states that meet the same criteria are equivalent under
it. A ranking chooses inside one equivalence class, below the level the claim speaks at. It
can neither strengthen the claim nor weaken it. Strengthening it would mean collapsing the
equivalence, which is moving the claim to states, and that is out of scope.

## What MCDT does with the same choice

MCDT does not make the choice principled either. It returns the whole antichain of minimal
resources, solved for as a set "without resorting to techniques such as scalarization", and
picks no point from it (E1). What it makes principled is the *front*. The order it uses is
on resources, not on implementations: two implementations with the same resources collapse
into one point (E2).

In the model's terms, resources correspond to criteria and implementations to states. So
MCDT's order sits where the model already has one, inclusion of criteria. The model's
analogue of the front is "the states that meet these criteria", which the Join page already
names and declines to order. MCDT can return its front because each primitive's solution
map is computable onto a poset (E4). No controller returns the set of states that meet its
criteria; it writes one.

Quantale-enriched co-design replaces yes-or-no feasibility with a value per design, such as
a cost summed through composition (E3). That value belongs to the pair being evaluated, not
to the history of computing it. It is the right theory for a cost that is a function of the
state. It does not cover a cost of the run.

## Where a ranking could act in a run

A ranking needs two or more candidates in hand, each meeting the criteria. The model has
three places where more than one outcome is in view, and none of them is that.

- **Across runs.** Two orders reach two settled states. Each run sees only its own. The
  other state is counterfactual, so there is nothing to compare within a run.
- **At a stop.** Rule 3 stops a run when a connection strains again at the same version.
  The two sides of an oscillation do not both meet the criteria: in each, one connection is
  strained. The decision rule 4 asks for is a decision about criteria or about which
  workflow stands, not a ranking of settled states.
- **Inside one controller's write.** A controller may draft several candidates and keep one.
  That choice is expression, and it is the controller's own business under its workflow's
  governance. The model does not need a system-wide order for it.

## Candidate orders

Each order was tested against two questions. Is it a function of the state, so that two
runs reaching the same state rank it the same? And can a run apply it without the run's
order deciding the result?

| ID | Order | A function of the state? | Verdict |
| --- | --- | --- | --- |
| O1 | Smallest change from the source change | Yes, given the run's start state and the source diff | Reject as a ranking. It favours the entry point |
| O2 | Cost in tokens or time | No. It is a cost of the path | Reject as a state order. It belongs to the ledger |
| O3 | Stability of prose and file layout | Yes, against the start state | Reject as a ranking. State it as a criterion when it matters |
| O4 | Graded criteria: a score per criterion in place of yes or no | Yes | Reject. It changes the claim |

**O1, smallest change from the source change.** It is well defined, but it rewards the state
closest to what landed at the source. That is the route the change arrived by. Canonical
execution replays from the highest affected set so that the entry point does not decide the
result. A ranking by proximity to the source puts the entry point back as the tie-breaker,
which is the habit "Order is not controlled" on the Canonical execution page warns against: believing whichever artifact was touched
first. It also measures mostly coordinates (prose, section order, layout), which the
Confluence page declares free.

**O2, cost in tokens or time.** Two runs that reach the same state can differ in cost, so
this ranks runs, not states. The ledger already owns cost. "The ledger never makes a run
correct", and it may change only what a run costs. If cost-aware scheduling becomes a goal,
the matching theory is quantale enrichment, as the MCDT research's P6 already says. Note
that E3 covers costs per design, so a path cost would need more than that theory as stated.

**O3, stability of prose and file layout.** This is a real preference, and teams hold it.
It is also the case the Confluence page already handles: coordinates are free until a
criterion constrains them, as a style guide constrains prose. A team that wants stable
layout states a criterion such as *files outside the change's span keep their paths*. Then
the preference is judged, versioned, and withdrawn like any other criterion, and it enters
the claim as topology. As a ranking it would bind silently and could not be refused.

**O4, graded criteria.** Scoring each criterion, the quantale move applied to criteria,
would let states be ranked by score. It changes "meets the same criteria" into "scores the
same", which moves the claim off criteria. A judge that reads prose also returns a noisier
grade than a verdict, and rule 3 already treats an unchanged input with a flipped verdict as
a defect. A graded judge would make that the normal case.

## Proposals

- **P1. Add no preference order on settled states.** Keep the Join page's "none of them is
  least" and the Confluence page's "provided the choice between the states was recorded" as they stand. *Cheap to
  revisit:* nothing has been built on either reading.
- **P2. Route preferences that matter through criteria.** This is already Settled on the
  Confluence page. The research adds only that it is the answer to #61: O1 and O3, where a
  team needs them, are criteria to state, not orders to rank by. *Cheap.*
- **P3. Keep cost with the ledger.** O2 changes what a run costs, never what it settles in.
  This reaffirms MCDT P6. *Cheap.*

No page change is proposed. If the Council wants the reasoning visible on the site, one
sentence on the Join page under "Not over states" would carry it: no order is placed on the
settled states, because a run holds only the one its order produced.

## If the Council adopts ranking anyway

These are the sections a ranking would change, with the status each change would carry.
Listed because the issue asks for them; the recommendation above is against.

| Page and section | Change | Proposed status |
| --- | --- | --- |
| Join, "Not over states" | States gain a preference order. "None of them is least" becomes "none is least under inclusion; one is preferred under the ranking" | **Open:** which order, and over which pool |
| Confluence, "The claim" | A note that the ranking chooses within the equivalence and leaves the claim unchanged | **Thesis** |
| Confluence, "What confluence is claimed over" | "Provided the choice between the states was recorded" gains "and made by the ranking" | **Open** |
| Canonical execution, "Order is not controlled" | The ranking becomes the rule that chooses between settled states, in place of a recorded decision | **Open:** how the pool is made independent of order |
| Canonical execution, "The run ledger schedules, it does not decide" | The ranking is applied by a controller, never by the ledger, which must not judge | **Thesis** |

*Load-bearing if adopted:* the "Order is not controlled" row. It needs a pool of candidate
states that does not depend on the run's order, which means a controller that returns
several states that meet its criteria. That is a clause in the controller interface, which
is Open and expensive to change.

## Confidence

- **High** that MCDT returns the front and does not choose a point from it (E1), and that
  its order is on resources (E2).
- **High** that a ranking chooses within the claim's equivalence and cannot change the claim
  without moving it to states. This follows from the claim's wording.
- **Medium** that no in-run place holds two candidates that both meet the criteria. It rests
  on reading the stop rules on the Canonical execution page; a future mechanism that drafts
  alternatives at the workflow level would reopen it.

## Strongest weakening evidence

- A controller does choose among drafts when it writes, and that choice is not recorded as a
  decision. If those choices drift by run order, the arbitrariness the issue describes is
  real, only located inside the controller rather than between settled states. The model's
  answer is that such a difference, when it matters, is an unstated criterion. That answer
  depends on someone noticing the difference.
- The confluence test diffs topology across entry points. Two runs that differ only in
  unranked coordinates pass it by design, so the test cannot surface a preference nobody
  wrote down.
