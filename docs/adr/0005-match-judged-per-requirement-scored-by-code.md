# A Match is judged per Requirement and scored by code

The model never gives a Match score. It lists what a Job posting asks for (its Requirements, each must-have or nice-to-have) and, for each one, says whether the Experience lines found for it show it, partly show it or don't. Code then checks that every cited line was really offered for that Requirement, turns a verdict without a valid citation into "not shown", and computes the score: a must-have weighs 3 and a nice-to-have 1, shown counts fully and partly shown counts half.

A score asked of a model directly drifts between runs, bunches around 70 to 85, and can't be explained. This one follows from verdicts the user can read, and is the same whenever the verdicts are.

## Considered Options

- **One prompt with the whole posting and the nearest lines, returning score and reasons:** one call instead of two or more, and what most tutorials do. Rejected for the reasons above, and because a single search for a whole posting finds lines about its loudest topic and misses the rest.
- **Similarity only, with no language model:** free and instant. Rejected because #61 showed that similarity numbers carry no absolute meaning: right lines scored as low as 0.16.

## Consequences

- A match takes several searches and at least two model calls, so it runs in the background.
- Each step is a small task with a fixed JSON shape, which a local model can do.
- A hostile posting can distort its own Requirements, but it can't set the score or invent a citation.
- Changing the weights changes every new score, so old and new scores stop being comparable. Matches would have to be made again.
