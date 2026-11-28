import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { dietaryTagLabel, parseDietaryTags, DIETARY_TAGS } from "@/lib/dietary-tags";
import { MENU_LOCALES } from "@/lib/menu-i18n";
import { ProductDietaryBadges } from "@/components/ProductDietaryBadges";

describe("Selos confirmados do cardápio", () => {
  it("não inventa selos para pratos sem informação ou para valores desconhecidos", () => {
    expect(parseDietaryTags(undefined)).toEqual([]);
    expect(parseDietaryTags("gluten_free")).toEqual([]);
    expect(parseDietaryTags(["vegan", null, "contains_milk", 1])).toEqual([]);
  });

  it("mantém apenas as marcações explícitas e elimina duplicatas", () => {
    expect(parseDietaryTags(["lactose_free", "gluten_free", "lactose_free", "unknown"])).toEqual([
      "lactose_free",
      "gluten_free",
    ]);
  });

  it("distingue bebida sem álcool de bebida que oferece uma versão sem álcool", () => {
    render(<ProductDietaryBadges tags={["alcohol_free_option"]} />);
    expect(screen.getByText("Opção sem álcool")).toBeInTheDocument();
    expect(screen.queryByText("Sem álcool", { exact: true })).not.toBeInTheDocument();
  });

  it("exibe os dois selos de um prato em português e em inglês", () => {
    const { rerender } = render(<ProductDietaryBadges tags={["gluten_free", "lactose_free"]} />);
    expect(screen.getByText("Livre de glúten")).toBeInTheDocument();
    expect(screen.getByText("Zero lactose")).toBeInTheDocument();
    rerender(<ProductDietaryBadges tags={["gluten_free", "lactose_free"]} locale="en" />);
    expect(screen.getByText("Gluten-free")).toBeInTheDocument();
    expect(screen.getByText("Lactose-free")).toBeInTheDocument();
  });

  it("tem uma legenda para todos os selos nos sete idiomas do cardápio", () => {
    for (const locale of MENU_LOCALES)
      for (const tag of DIETARY_TAGS) {
        expect(dietaryTagLabel(tag, locale)).toBeTruthy();
      }
  });
});
