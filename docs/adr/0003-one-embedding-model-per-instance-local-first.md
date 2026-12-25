# One embedding model per instance, local-first

Each JobPilot instance embeds every Experience line with exactly one embedding model, chosen in config. The default is a local model served by Ollama, so the author can use JobPilot for free and their Experience never leaves their machine. A hosted model (OpenAI, on the user's own key) is a second implementation of the same `Embedder` interface, for a possible hosted product later. Vectors from different models are not comparable and can differ in length, so mixing models in one index would make similarity search meaningless. Instead, every stored vector records the model that made it, and a re-embed command rebuilds them all when the instance's model changes.

## The local model

The default is `qwen3-embedding:0.6b` (Apache 2.0, 639 MB, 1,024 numbers per vector), chosen in #61 by comparing three small multilingual models on a fictional resume of 26 lines, with 40 searches whose right line was written down before any model ran:

| Model | Licence | Right line first | In the top three | Hebrew searches, top three |
| --- | --- | --- | --- | --- |
| **`qwen3-embedding:0.6b`** | Apache 2.0 | **34 of 40** | **38 of 40** | 9 of 10 |
| `embeddinggemma-2:270m` | Apache 2.0 | 28 of 40 | 36 of 40 | 7 of 10 |
| `bge-m3` | MIT | 27 of 40 | 33 of 40 | 9 of 10 |

- **Searches carry an instruction.** The model's authors ask for a sentence before each search and none before documents. Without it, the right line came first for only 20 of 40. So the `Embedder` interface says whether a text is a line or a search.
- **Search has no similarity cut-off.** Right lines scored as low as 0.16, and the best line for a search the resume can't answer scored up to 0.32. A cut-off at 0.30 would have hidden 7 of the 40 right lines and still let some noise through. Another model would need this measured again.

## Considered Options

- **OpenAI only, on the user's key:** the simplest choice, and the 1,536-dimension column was first sized for it. Rejected as the default because every use costs money, and the author wants to use JobPilot themselves at no recurring cost.
- **A model chosen per user:** each user's vectors would live in a different space, with its own column size and index. That adds complexity for no benefit at this stage.

## Consequences

- The vector column has 1,024 dimensions, and OpenAI's model is asked for the same length, so switching between the two needs only a re-embed.
- Which local model is used is fixed in code (`rag/ollama`), not a setting: its instruction, its vector length and the column belong together.
- The vector column's dimension follows the instance's chosen model, so changing to a model of another length means a migration plus a re-embed.
- A hosted deployment must pick its model when it is planned, and it cannot simply reuse vectors made locally.
