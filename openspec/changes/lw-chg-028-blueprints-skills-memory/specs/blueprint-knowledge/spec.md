# Spec Delta

## Purpose

Acceptance scenarios of `lw-chg-028-blueprints-skills-memory` for the blueprint-knowledge
experiment. Source: the "Works" sentence of each step and the "Order and verdicts" paragraph of
`proposal.md`. The experiment adds data files in a separate workspace folder and changes no
product behaviour; these scenarios state how a person judges the experiment, not new system
behaviour. Ids are stable. Tests, where a scenario can be checked automatically, carry
`[lw-chg-028-blueprints-skills-memory/AC-n]` in the title; scenarios judged by a person are
manual and their result goes on the checklist wiki page.

## ADDED Requirements

### Requirement: One blueprint as a model and wiki (step 1)

The experiment SHALL move the `adlc-app-pipeline` blueprint into a model with views and wiki
pages in the separate experiment folder, and SHALL record how faithfully each section moved.

#### Scenario: AC-1 Every section and Sources can be read

- **WHEN** a person opens the experiment workspace and reads the blueprint wiki pages
- **THEN** they can read every one of the 14 numbered sections and Sources, in preview or in edit mode

#### Scenario: AC-2 The change-path flow can be followed in the embedded view

- **WHEN** a person opens the wiki page of section 3
- **THEN** the embedded view shows the flow of section 3, redrawn from the original flowchart
- **AND** the page keeps the original Mermaid source as a fenced code block

#### Scenario: AC-3 Links out of the blueprint can be reached

- **WHEN** a person follows the links on the blueprint wiki pages
- **THEN** they reach the tech-radar and naming-standard links
- **AND** they reach all four example files, which stay in the blueprints repository

#### Scenario: AC-4 The fidelity checklist records a verdict per section

- **WHEN** a person opens the fidelity checklist wiki page after step 1
- **THEN** the page records, for every section, a verdict of lossless, restructured or linked-out
- **AND** the page records per section whether it is readable in preview, because tables stay verbatim in the page source

### Requirement: A skill linked to a model element (step 2)

The experiment SHALL link a skill from skills-registry to an element of the blueprint model by
skill id and version.

#### Scenario: AC-5 An element leads to the exact skill version

- **WHEN** a person opens an element that a skill serves
- **THEN** from that element they reach the exact version of that skill in git

#### Scenario: AC-6 The skill link survives the model round-trip

- **WHEN** the model with the skill link is saved and loaded again from its `.archjson` file
- **THEN** the skill link is still there and still leads to the same skill version

### Requirement: Decisions and facts next to the model (step 3)

The experiment SHALL keep decisions and facts beside the model, while git and pull requests stay
the record of who decided what and when.

#### Scenario: AC-7 A decision is findable next to its element and attributable

- **WHEN** a decision is made during the experiment and a person looks at the element it concerns
- **THEN** the decision is findable next to that element
- **AND** it is attributable through the comment author, the audit principal or the git commit

#### Scenario: AC-8 A decision survives a restart

- **WHEN** the workspace server is restarted
- **THEN** the decision made during the experiment is still there next to the element it concerns

### Requirement: Requirements shown or linked (step 4)

The experiment SHALL let a person navigate from a model element to the requirements that govern
it, while the requirements repository stays the source of the requirement text.

#### Scenario: AC-9 An element leads to its governing requirements

- **WHEN** a person opens an element that requirements govern
- **THEN** from that element they reach the governing requirement IDs and their current text in the requirements repository

#### Scenario: AC-10 No requirement text is duplicated

- **WHEN** the data files of the experiment workspace are checked
- **THEN** requirements appear there by ID and URL, and no requirement text is copied into the workspace

### Requirement: Order and verdicts

Step 1 SHALL come first; steps 2, 3 and 4 depend on its result. Each step SHALL be judged on its own, and
the maintainer decides per step whether to keep it.

#### Scenario: AC-11 Each step gets its own verdict

- **WHEN** the steps have been tried, step 1 first
- **THEN** the checklist wiki page records a verdict for each step that was tried
- **AND** the maintainer decides per step whether to keep it
