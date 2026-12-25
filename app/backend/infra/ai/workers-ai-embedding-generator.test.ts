import { describe, expect, it } from "vitest";
import { WorkersAiEmbeddingGenerator } from "./workers-ai-embedding-generator";
import { EmbeddingGenerationError } from "~/backend/domain/article-embedding";

describe("WorkersAiEmbeddingGenerator", () => {
  /* 手元では既定で繋がない。理由と戻し方が、同期の記録から分かるようにする。 */
  it("says how to turn Workers AI on when it is not bound", async () => {
    const generate = new WorkersAiEmbeddingGenerator(undefined).embed(["本文"]);
    await expect(generate).rejects.toThrow(EmbeddingGenerationError);
    await expect(generate).rejects.toThrow(/REMOTE_AI=1/u);
  });
});
