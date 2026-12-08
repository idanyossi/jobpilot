# One embedding model per instance, local-first

Each JobPilot instance embeds every Experience line with exactly one embedding model, chosen in config. The default is a local model served by Ollama, so the author can use JobPilot for free and their Experience never leaves their machine. A hosted model (OpenAI, on the user's own key) is a second implementation of the same `Embedder` interface, for a possible hosted product later. Vectors from different models are not comparable and can differ in length, so mixing models in one index would make similarity search meaningless. Instead, every stored vector records the model that made it, and a re-embed command rebuilds them all when the instance's model changes.

## Considered Options

- **OpenAI only, on the user's key:** the simplest choice, and the 1,536-dimension column was first sized for it. Rejected as the default because every use costs money, and the author wants to use JobPilot themselves at no recurring cost.
- **A model chosen per user:** each user's vectors would live in a different space, with its own column size and index. That adds complexity for no benefit at this stage.

## Consequences

- The vector column's dimension follows the instance's chosen model, so changing models means a migration plus a re-embed.
- A hosted deployment must pick its model when it is planned, and it cannot simply reuse vectors made locally.
