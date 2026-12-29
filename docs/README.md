# SIPERALAB Documentation

This folder holds all product and technical documents for SIPERALAB. Every developer and AI agent must read these files before they change code.

## Folder Structure

| Path                                       | Content                                                          |
| ------------------------------------------ | ---------------------------------------------------------------- |
| [prd/README.md](prd/README.md)             | Product Requirements Documents (what we build and why)           |
| [trd/README.md](trd/README.md)             | Technical Requirements Documents (how we build and verify it)    |
| [architecture.md](architecture.md)         | System architecture, data model, state machine, and shared rules |
| [templates/README.md](templates/README.md) | Standard templates for new PRD and TRD files                     |

## Reading Order

1. Read `AGENTS.md` in the root folder.
2. Read `architecture.md` to understand the SvelteKit, TypeScript, and PostgreSQL setup.
3. Read the target `prd/NN-<name>.md` file.
4. Read the matching `trd/NN-<name>.md` file.

## Writing Standard

All documents in this folder follow **ASD-STE100** (Simplified Technical English):

- Use active voice.
- Write short sentences with one idea per sentence.
- Use simple and consistent technical terms.
- Do not use contractions.
