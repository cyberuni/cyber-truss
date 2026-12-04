# Evidence

## Claim E1: MCDT returns the whole Pareto front and picks no point from it

Date: 2026-12-03
Status: supports
Confidence: high on the front; medium on "the choice is left to the designer"

Source:
- Label: Censi, A Mathematical Theory of Co-Design (abstract; Remark 3; Def. 11)
- URL: https://ar5iv.labs.arxiv.org/html/1512.08055
- Type: paper

Notes:
- Abstract: "the solution is an antichain (Pareto front) of resources."
- Remark 3: the goal is "the optimal trade-off of resources ('Pareto front')", solved for
  as a set "without resorting to techniques such as scalarization".
- Def. 11 uses Min, "rather than min, which would presume the existence of a least
  element". This is the same observation as the Join page's "none of them is least".
- No rule for choosing one point from the front was found in the text read verbatim. That
  the choice is left to the designer is a reading of that absence, not a quote.

## Claim E2: MCDT orders resources, not implementations

Date: 2026-12-03
Status: supports
Confidence: high

Source:
- Label: Censi 2015, Def. 10 and Def. 11
- URL: https://ar5iv.labs.arxiv.org/html/1512.08055
- Type: paper

Notes:
- Def. 10: the implementation space is "a set", while functionality and resources are
  posets. Implementations enter only through `exec` and `eval`.
- Def. 11 describes `h` as a map "that abstracts over implementations". Two implementations
  with the same `eval` value collapse into one point of the front, and the theory does not
  distinguish them.
- The model's analogue: criteria correspond to resources, states to implementations. MCDT's
  order lives on the criteria side, where the model already has one (inclusion).

## Claim E3: Quantale enrichment attaches a value to each design, not to a computation

Date: 2026-12-03
Status: supports
Confidence: high

Source:
- Label: Riess et al., Quantale-Enriched Co-Design (abstract; Def. 3; Examples 1 to 5;
  Eq. 3 to 5; Theorem 1)
- URL: https://arxiv.org/abs/2603.29921
- Type: paper

Notes:
- The abstract says it "lifts co-design from boolean feasibility to quantitative
  evaluation". Def. 3: a design problem maps each pair (resource, functionality) to a
  quantale value, "a measure of how well the query (r,f) is satisfied".
- Example 2, the Cost quantale ([0,∞], ≥, +, 0): series composition is
  `inf_m d1(r,m) + d2(m,f)`, the cheapest intermediate with costs summed. Theorem 1 keeps
  series, parallel, and feedback valid over any commutative quantale.
- The value is static per pair and composed algebraically. The paper models no cost that
  depends on the process or history of computing a design. A token or wall-time cost of a
  run is that kind of cost, so it is outside this theory as stated.

## Claim E4: MCDT computes the front by querying primitives, without enumerating designs

Date: 2026-12-03
Status: supports (with caveat)
Confidence: medium

Source:
- Label: Censi 2015, abstract, intro, Example 3, Problem 2
- URL: https://ar5iv.labs.arxiv.org/html/1512.08055
- Type: paper

Notes:
- Example 3 allows the implementation space to be "all chassis that could ever be designed"
  as well as a catalogue. Each primitive's `h` is evaluated at a given functionality, and
  Kleene ascent runs over antichains.
- What the method needs is each primitive's `h` as a computable map onto a poset of
  resources. The lattice model's controllers write one state; none returns the set of states
  that meet its criteria. The Problem 2 wording was read through a summary, not verbatim.
