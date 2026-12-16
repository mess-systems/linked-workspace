# Tasks: lw-chg-028 one blueprint, skills, decision memory and requirements

## 1. Approval (maintainer) - done 2026-12-16

- [x] 1.1 Proposal merged in #111 with `Refs #108`; the maintainer approved the change in chat on 2026-12-16
- [x] 1.2 Status `approved`, acceptance scenarios, design and tasks added; `plan:next` lists the change under Ready to implement

## 2. Before the experiment (#108)

- [x] 2.1 The maintainer answered Open Question 1 of `design.md` on 2026-12-16: the separate folder is `examples/blueprint-knowledge/` in this repository, and it does not ship with the product distribution. No data file is created before that.

## 3. Experiment (#108), data files only in the separate folder

- [ ] 3.1 Create the separate workspace data directory (`archjson/`, `pages/`, `views/`) at the location decided in 2.1, and open it with `DATA_DIR`. Verified by: the server starts on that folder.
- [ ] 3.2 Step 1: the blueprint model (change path of section 3, delivery layers of section 2, views "Change path" and "Layers") arrives as an import proposal that a human accepts. Verified by: AC-2 (view part), and `validate:archjson` on the model.
- [ ] 3.3 Step 1: wiki pages per section or section group, `[[el:id]]` links, the embedded flow view, the fenced Mermaid source, tables verbatim, URL links to `examples/`, tech radar and naming standard. Verified by: AC-1, AC-2, AC-3 (manual walkthrough in preview and edit mode).
- [ ] 3.4 Step 1: fidelity checklist wiki page with a verdict per section and preview readability per section. Verified by: AC-4.
- [ ] 3.5 Step 2, only if step 1 is judged worth keeping: link a skill by id and version to an element, with the mechanism chosen for Open Question 8. Verified by: AC-5, AC-6.
- [ ] 3.6 Step 3, only if step 1 is judged worth keeping: record a decision made during the experiment next to the element it concerns. Verified by: AC-7, AC-8.
- [ ] 3.7 Step 4, only if step 1 is judged worth keeping: link governing requirements by ID and URL, with the option chosen for Open Question 9. Verified by: AC-9, AC-10.
- [ ] 3.8 Record the verdict per step on the checklist wiki page for the maintainer's decision. Verified by: AC-11.
- [ ] 3.9 Gates: `bun run check:all`; no product code, schema, fixture or documentation change in the diff.

## 4. Close-out

- [ ] 4.1 Pull request with the scenario table of the template; the maintainer records the step verdicts.
- [ ] 4.2 Status `done`, archive with `--skip-specs` (the experiment changes no product behaviour, so its scenarios do not enter `openspec/specs/`), `plan:next`.
