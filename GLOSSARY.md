# JobPilot

JobPilot helps a job seeker decide which jobs to apply to, tailor their resume to each one using only their real background, and keep track of every application.

## Language

### The job seeker's background

**Experience**:
Everything the user has given JobPilot about themselves (resume, project write-ups); the only source JobPilot may draw on when it describes the user.
_Avoid_: Profile, background, user data

**Experience document**:
One thing the user gave JobPilot about themselves, such as a resume or a project write-up; together, the user's Experience documents make up their **Experience**.
_Avoid_: File, upload, source

**Experience line**:
One citable unit of an **Experience document**, such as a resume bullet or a short paragraph, read together with the section it sits under; the thing a **Match reason** or **Tailored bullet** points at. Its ID survives a replace of the document when its text and section are unchanged, so a citation stays valid.
_Avoid_: Chunk, passage, snippet

### Jobs and fit

**Job posting**:
An advertisement for an open role, published by a company and saved by the user.
_Avoid_: Job, listing, opening, vacancy

**Match**:
How well a **Job posting** fits the user's **Experience**, expressed as a **Match score** and its **Match reasons**.
_Avoid_: Fit, compatibility, rating

**Match score**:
A number from 0 to 100 summarising a **Match**.
_Avoid_: Fit score, rating, percentage

**Match reason**:
One statement explaining part of a **Match**, always citing the piece of **Experience** it rests on.
_Avoid_: Explanation, justification

**Requirement**:
One thing a **Job posting** asks for, either a must-have or a nice-to-have, judged against the user's **Experience** as shown, partly shown or not shown.
_Avoid_: Criterion, skill, qualification

**Gap**:
A **Requirement** that the user's **Experience** doesn't show; never a **Match reason**, because there is nothing to cite.
_Avoid_: Weakness, missing skill

**Tailored bullet**:
A resume line rewritten for one **Job posting**, always citing the **Experience** it came from.
_Avoid_: Generated bullet, AI bullet, suggestion

### Applying

**Application**:
The fact that the user applied to a specific **Job posting**; it has exactly one **Application status** at a time.
_Avoid_: Submission, candidacy

**Application status**:
Where an **Application** stands: applied, next round, offer, rejected, or withdrawn.
_Avoid_: Stage, state, phase
