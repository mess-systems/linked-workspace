# Spec Delta

## Purpose

How a person accepts some, but not all, operations of a proposal that arrived over MCP. Source requirement: LW-FR-REV-007. This scenario was drafted as `lw-chg-004-mcp-canvas-snapshot-act/AC-10` and moved here on 2026-12-05; numbering starts at AC-1 in this change.

## ADDED Requirements

### Requirement: A person can accept selected operations

A `human` principal with write access SHALL be able to accept selected operations of a proposal, as required by LW-FR-REV-007.

#### Scenario: AC-1 Accept selected operations

- **WHEN** a reviewer with write access accepts two of the three operations of a proposal
- **THEN** only those two appear on the canvas and in the saved file, and the saved file passes the schema
- **AND** the audit log records the agent that proposed and the person who accepted
- **AND** an operation that refers to an element created by an unselected operation cannot be selected
