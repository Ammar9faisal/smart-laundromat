# Generative AI use disclosure

This disclosure supports §13 of the revised EECS 4413 specification.

| Tool | Documented use | Artifacts and verification |
|---|---|---|
| OpenAI Codex | Assisted with this repository cleanup, documentation consolidation, and submission packaging verification. | Revised the README and technical references and updated the packaging script. Checked documents against source, the revised specification, prior evidence, and regression results. |
| AI-assisted LaundryAI development | The surviving development audit records assistance with diagnosis, implementation, and testing. The development assistant and model identifiers for that work require team confirmation. | Changes covered the Gemini schema adapter, conversation handling, deterministic search and planning, booking handoff, and tests. Verification included offline regression fixtures and live Gemini calls with synthetic data. |
| AI-assisted frontend refactoring | The commit for the UI update records AI-assisted refactoring. The tool and model require team confirmation. | The commit covers UI changes. Current frontend tests, ESLint, TypeScript, and the production build passed. Interaction testing is recorded separately. |
| Google Gemini | Application runtime model for structured intent extraction and care-label analysis. The team used the live API during development to evaluate provider behavior. | The December 2 live evaluation used the recorded model and in-memory application data. [Machine-readable results](AI_LIVE_EVALUATION.json) |

AI assistance helped turn scheduling edge cases into reproducible tests and consolidate overlapping technical notes. The LaundryAI audit also exposed limits in generated schemas and model interpretations that offline validation alone could miss.

| Earlier behavior | Documented correction |
|---|---|
| Gemini rejected a generated response schema with HTTP 400 because the grammar was too large. | The adapter now sends a compact schema. FastAPI still validates the output against strict domain models. |
| Extraction sometimes omitted dates or times during multi-turn search. | The backend retains typed constraints, resolves unambiguous calendar expressions, and requests clarification for missing information. |
| A broad window beginning in the past could reject a valid cycle later that day. | The search clamps candidate starts to the current time and applies booking validation to each candidate interval. |

The team should confirm earlier tool names and model versions, each member's use of AI, other affected artifacts, and which generated changes received human review. This record covers documented activities. [Reproduction commands and results](TESTING.md)
