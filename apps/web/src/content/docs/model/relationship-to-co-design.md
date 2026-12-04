---
title: Relationship to co-design theory
description: Where the model rests on Monotone Co-Design Theory and constraint propagation, and where it goes further
---

:::caution[Design, not implementation]
Nothing described here is built. See [the model overview](/cyber-truss/model/).
:::

Monotone Co-Design Theory (MCDT) is the closest existing mathematics to the model's criteria
layer. Andrea Censi introduced it in
[*A Mathematical Theory of Co-Design*](https://arxiv.org/abs/1512.08055) (2015) to design
robots whose parts depend on each other in cycles. Constraint propagation is the second
neighbour. Its Chaotic Iteration Theorem is the result the
[confluence claim](/cyber-truss/model/confluence/#confluence-within-a-criteria-version)
rests on.

The model takes the theory and leaves the tooling. MCDT is the reference for how the parts
of a design compose. Constraint propagation is the reference for how a run behaves. Neither
reaches intent, runs over time, or approval, and those are most of what the model adds.

## What MCDT is

A *design problem* relates what it provides, its functionality, to what it needs, its
resources. Both are partially ordered. For a required functionality, its solution is the
set of minimal resources that deliver at least that much. Censi calls that set an
antichain: no member is below another. An empty antichain means the functionality is
infeasible (Censi 2015, Definitions 10 and 11).

Design problems connect through *co-design constraints*. A constraint says the resource one
problem needs must be provided as functionality by another. Problems compose in series, in
parallel, and in feedback loops, and the class of monotone design problems is closed under
all three (Censi 2015, Theorem 1). A loop is solved as a least fixed point, reached by
ascending from the bottom of the order. Fong and Spivak present the same structure as
profunctors in a compact closed category, in
[chapter 4 of *Seven Sketches in Compositionality*](https://math.libretexts.org/Bookshelves/Applied_Mathematics/Seven_Sketches_in_Compositionality%3A_An_Invitation_to_Applied_Category_Theory_(Fong_and_Spivak)/04%3A_Co-design_-_Profunctors_and_Monoidal_Categories).

Its published applications are physical: robots, control systems, vehicles, and mobility
fleets. A literature search in November 2026 found no application to software,
requirements, or agent systems. That is an absence claim from one search, not a proof.

## How the concepts map

Each row is marked by how well the MCDT concept fits the model's.

| MCDT | Lattice model | Fit |
| --- | --- | --- |
| Design problem | [Artifact-set](/cyber-truss/model/artifact-sets/) with its [controller](/cyber-truss/model/controller/) | **Partly.** It fits at the criteria layer only. A design problem is a known monotone map, and a controller makes judgements |
| Co-design constraint | [Connection](/cyber-truss/model/connections/): a relation that must hold | **Well.** Both are declarative relations, never handlers |
| One poset is the resource of one problem and the functionality of the next | [Specification is a role per edge](/cyber-truss/model/specification/#specifies-is-a-relation-not-a-layer), not a layer | **Well.** A set specifies on one edge and implements on another, the way a poset plays both parts |
| The constraint is oriented; a query can run from either end | [Connections are undirected](/cyber-truss/model/connections/#connections-are-undirected): the relation may be oriented, the traversal is free | **Well.** The Connections page separates the orientation of the relation from the direction of traversal, which is MCDT's arrangement |
| The antichain of minimal resources is unique; many implementations reach it | [Confluence over criteria, not states](/cyber-truss/model/confluence/#the-claim): several states can meet one set of criteria | **Well.** MCDT reaches the same split independently: the answer is unique, the ways of meeting it are not |
| Empty antichain: infeasible | [Conflict](/cyber-truss/model/join/#conflict): a join no state can meet | **Well,** with one difference. MCDT reports infeasibility and stops. The model needs a recorded decision to go on |
| Feedback as a least fixed point | [Cycles must come to rest](/cyber-truss/model/canonical-execution/#cycles-must-come-to-rest) | **Partly.** The fixed point covers criteria within a version. Writes that flip a state need rule 3, which MCDT has no counterpart for |
| Closure under interconnection | [Whether canonical execution is unique and composes](/cyber-truss/model/open-questions/#does-an-intent-determine-one-set-of-workflows) | **Partly.** MCDT answers composition for monotone parts. Nothing yet shows a controller is one |
| Nothing | Intent, distillation, independent derivation, the leash | **Not at all.** See [What MCDT does not cover](#what-mcdt-does-not-cover) |

The antichain row is the one that matters most. The model arrived at "the join is over
criteria, not states" from the observation that criteria rarely determine one state. MCDT
arrived at the same structure from engineering design, where a requirement has many
implementations and one set of minimal costs. The two got there separately.

The row also has a limit. MCDT orders resources, so its antichain is a set of mutually
incomparable best options. The model puts no order on states. It records the choice between
settled states, and does not call them a front.

## The order-independence result

The [Join](/cyber-truss/model/join/) page shows that merging criteria in any order gives
one result. That leaves out how the criteria are produced: each controller derives from
what has reached it so far, so a different order feeds it a different partial join.

Constraint propagation closes that gap. The model reads as a constraint problem: an
artifact-set is a variable, a connection is a binary constraint, and a controller is a
function that narrows its own set. Apt's Chaotic Iteration Theorem, in
[*The Essence of Constraint Propagation*](https://arxiv.org/abs/cs/9811024) (1998), after
Cousot and Cousot, says that every fair order of such functions reaches the same least
fixed point when three conditions hold:

- **Monotone.** More criteria in never means fewer criteria out. This gives uniqueness.
- **Only adds.** Each step keeps every criterion it was given (inflationary). This gives
  termination, and it matters because a run starts from the standing criteria rather than
  from nothing.
- **Finite.** The criteria a run can derive form a finite set. Criteria are prose, so this
  is an assumption about how controllers derive.

Apt also proves that every schedule of his generic worklist algorithm that terminates gives
the same result. The run ledger is that algorithm, so
[the ledger schedules, it does not decide](/cyber-truss/model/canonical-execution/#the-run-ledger-schedules-it-does-not-decide)
is the theorem applied.

The Confluence page states the result, its conditions, and what is inferred rather than
read, in
[Confluence within a criteria version](/cyber-truss/model/confluence/#confluence-within-a-criteria-version).
This page does not repeat it.

The conditions are sufficient, not necessary. A step that breaks them removes the
guarantee. It does not show that order changes the result.

### The steps that break the conditions

The model does not claim every step meets the conditions. It names the steps that break
them and handles each one outside the theorem.

| Step | Which condition it breaks | How the model handles it |
| --- | --- | --- |
| Replacing or removing a standing criterion | Only adds | The [leash](/cyber-truss/model/workflow/#leash) stops the write for an approver, unless a pre-approval covers it |
| Refusing an approval | Only adds | A [major bump](/cyber-truss/model/canonical-execution/#cycles-must-come-to-rest) to the run's criteria, which withdraws the writes that rested on the refused criterion |
| A conflict | No state meets the criteria | A [recorded decision](/cyber-truss/model/join/#conflict) settles which criterion stands, and starts a new version |
| Distillation, reading a change for its intent | There is no order on intents | [Canonicalization](/cyber-truss/model/confluence/#two-ways-to-buy-it-and-why-one-is-impractical): one root intent is routed, so there is nothing for order to change |
| A derivation that is not monotone | Monotone | Nothing in the leash catches it, because it only adds. The [handoff](/cyber-truss/model/controller/#the-handoff) makes monotone derivation a contract on the controller |

So confluence is the theorem within a criteria version, plus recorded decisions between
versions. Two routes that cross a version boundary reach the same criteria because the same
decisions are recorded, not because order stopped mattering.

The shrink check in
[Cycles must come to rest](/cyber-truss/model/canonical-execution/#cycles-must-come-to-rest)
enforces the second condition with a lookup. Nothing enforces the first. A derivation that
adds the wrong criteria grows the set like a right one.

A small example shows why the first condition is needed on its own. Take two steps that
each only add: *f* adds *a*, and *g* adds *b* only when *a* is absent. Run *f* first and the
criteria settle at {*a*}. Run *g* first and they settle at {*a*, *b*}. Step *g* conditions
on absence, which is the likely way a controller breaks the contract: "if the spec says
nothing about X, assume Y."

### Propagation cannot prove a conflict absent

Settled criteria do not mean a state exists. In constraint propagation, local consistency
neither implies nor is implied by global consistency (Apt 1998, section 1.1). The
[Join](/cyber-truss/model/join/#conflict) page applies this: a conflict that runs around a
cycle of connections shows up only when the controllers write.

## Human on the loop, in the loop at the non-monotone steps

The phrase this section examines began as "MCDT in the loop, human on the loop." No
published source for it was found. Treat it as coined here.

The standard terms come from autonomous weapons policy. In Human Rights Watch's
[*Losing Humanity*](https://www.hrw.org/report/2012/11/19/losing-humanity/case-against-killer-robots)
(2012), a system with a person *in the loop* acts only on a person's command. With a person
*on the loop*, it acts under a person's oversight, and the person can override it. With a
person *out of the loop*, it acts with no human input.

The CALM theorem says where a person has to stand. Hellerstein and Alvaro, in
[*Keeping CALM*](https://arxiv.org/abs/1901.01930) (CACM 2020), prove that a computation
has a consistent implementation without coordination if and only if it is monotone.
Non-monotone steps need coordination. In this model the coordinator is a person, or a
decision a person recorded, at a version boundary.

That makes the slogan precise, and corrects it. The monotone work runs in the loop with no
person. A person supervises it from outside. At a non-monotone step the write cannot go on
without them, so for that branch they are *in* the loop, not on it.

| Step | Monotone and only adds? | Who acts | Position of the person |
| --- | --- | --- | --- |
| Joining criteria at a controller | Yes: set union | `truss` | On the loop |
| Scheduling the ledger, the oscillation lookup | Yes: changes cost, never the result | `truss` | On the loop |
| A controller deriving criteria from intent | Assumed, untested | Agent | On the loop. This is the unproven part |
| Distillation | No order exists | Agent | On the loop, outside any theorem |
| An additive owned write whose criteria pass | Yes | Agent | On the loop |
| Replacing or removing a standing criterion | No: takes a criterion away | Approver | In the loop, unless pre-approved |
| A conflict | Infeasible | Approver | In the loop: a decision |
| An output write | Cannot be undone | Approver | In the loop |

The accurate form: **a person on the loop by default, and in it at every non-monotone
step.** [Pre-approval](/cyber-truss/model/workflow/#leash) moves a person from in to on for
one run.

The output write sits in the table for a different reason. It stops because it is
permanent, which is a behavior-layer concern, not a monotonicity one. The theorem explains
part of the leash, not all of it.

Oversight from on the loop has a known weakness. Leins and Kaspersen, in
[*7 Myths of Using the Term "Human on the Loop"*](https://carnegiecouncil.org/media/article/7-myths-of-using-the-term-human-on-the-loop)
(Carnegie Council, 2021), argue that it degrades with speed, boredom, and gaps in
information. That is why the model keeps blocking stops at the non-monotone writes rather
than relying on a supervisor to notice them.

## What MCDT does not cover

MCDT solves a design once, over maps it is given. The model runs continuously over a
repository, and most of it falls outside the theory.

- **Intent.** MCDT starts from a required functionality. It has no step that works out what
  a change is for.
- **Distillation.** Reading a change back to its intent has no order to be monotone in.
- **Runs over time.** MCDT has no persistent state, no versions, no people who answer at
  different speeds, and no branches that settle separately.
- **Approval.** Nothing in MCDT stops for a person or records a decision.

Its guarantees also assume each node is a known monotone map. Carlone and Pinciroli, in
[*Robot Co-design: Beyond the Monotone Case*](https://arxiv.org/abs/1902.05880) (ICRA 2019),
note that MCDT requires every relation between functionality and resources to be monotone.
Real design spaces leave that case. In this model, whether a controller is even a function
is [open](/cyber-truss/model/open-questions/#do-controllers-derive-the-same-criteria-from-one-intent).
Until that is answered, every guarantee borrowed from MCDT here is conditional.

A wrong model fails the same way in both. An MCDT solver converges with confidence on a
design the model got wrong. A wrong workflow normalizes every entry point onto the same
wrong place. MCDT offers no protection against it.

## Why its tooling is not adopted

The model's lattice is a powerset of criteria. Its join is set union, and checking
feasibility needs union and a lookup, not a solver. MCDT's solvers exist for numeric
resource spaces, which the model does not have.

The reference tooling also shows no sign of maintenance. In November 2026 PyMCDP's project
site served an expired certificate, its main repository returned 404, and the only copy
found was a [2017 fork](https://github.com/fgolemo/mcdp). An independent library,
[codesign-mcdp](https://github.com/cbriat/codesign-mcdp), appeared in 2026.

The decision is cheap to revisit. If the ledger starts optimizing cost, such as tokens or
wall time, quantale-enriched co-design is the matching theory
([Riess et al., 2026](https://arxiv.org/abs/2603.29921)).
