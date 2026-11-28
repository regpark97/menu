import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { DIETARY_TAGS } from "@/lib/dietary-tags";
import { DESCRIPTION_LIMIT } from "@/lib/format";

const menu = JSON.parse(
  readFileSync(resolve(process.cwd(), "content/moinho/menu-2026.json"), "utf8"),
) as {
  categories: string[];
  products: {
    name: string;
    category: string;
    description: string | null;
    price_cents: number;
    dietary_tags?: string[];
  }[];
};

describe("Dados de importação do Moinho", () => {
  it("não duplica nomes e só usa categorias existentes no catálogo", () => {
    const names = menu.products.map((p) =>
      p.name
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase(),
    );
    expect(new Set(names).size).toBe(names.length);
    for (const product of menu.products) expect(menu.categories).toContain(product.category);
  });

  it("inclui apenas preços conhecidos em centavos e descrições completas que cabem no banco", () => {
    for (const product of menu.products) {
      expect(Number.isInteger(product.price_cents), product.name).toBe(true);
      expect(product.price_cents, product.name).toBeGreaterThan(0);
      expect(product.description?.length ?? 0, product.name).toBeLessThanOrEqual(DESCRIPTION_LIMIT);
      for (const tag of product.dietary_tags ?? []) expect(DIETARY_TAGS).toContain(tag);
    }
  });

  it("usa a carta de drinks para os sucos e não chama a opção sem álcool de totalmente sem álcool", () => {
    expect(menu.products.find((p) => p.name === "Suco de Laranja")?.price_cents).toBe(1290);
    expect(menu.products.find((p) => p.name === "Moskow Moi")?.dietary_tags).toEqual([
      "alcohol_free_option",
    ]);
    expect(menu.products.find((p) => p.name === "Pink Lemonade")?.dietary_tags).toEqual([
      "alcohol_free",
    ]);
  });
});
