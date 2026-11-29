import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Tables } from "@/integrations/supabase/types";

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: { component: React.ComponentType }) => ({
    options,
    useParams: () => ({ slug: "cantina" }),
    useSearch: () => ({}),
  }),
}));

vi.mock("@/lib/telemetry", () => ({ initTelemetry: vi.fn(), track: vi.fn() }));
const queryState = vi.hoisted(() => ({ errorTable: "" }));

const tenant = {
  id: "t1",
  slug: "cantina",
  name: "Cantina Verde",
  tagline: null,
  logo_url: null,
  bg_image_url: null,
  wifi_ssid: null,
  google_review_url: null,
} as Tables<"public_menu">;
const categories = [
  { id: "c1", tenant_id: "t1", name: "Bebidas", sort_order: 1 },
] as Tables<"public_menu_children">[];
const products = [
  {
    id: "p1",
    tenant_id: "t1",
    category_id: "c1",
    name: "Café da casa",
    description: "Leite fresco",
    price_cents: 1300,
    is_featured: false,
    is_available: true,
    media_url: "/hero.jpg",
    media_type: "image",
    media_gallery: [],
    modifiers: [{ group: "Tamanho", options: [{ name: "Grande", price_cents: 200 }] }],
    sort_order: 1,
  },
] as Tables<"public_menu_products">[];

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      const result = {
        select: () => result,
        eq: () => result,
        order: async () => ({
          data: table === "public_menu_products" ? products : categories,
          error: queryState.errorTable === table ? { message: "offline" } : null,
        }),
        maybeSingle: async () => ({
          data: table === "public_menu" ? tenant : null,
          error: queryState.errorTable === table ? { message: "offline" } : null,
        }),
      };
      return result;
    },
  },
}));

const translated: Record<string, string> = {
  Bebidas: "Drinks",
  "Café da casa": "Breakfast coffee",
  "Leite fresco": "Fresh milk",
  Tamanho: "Size",
  Grande: "Large",
};

vi.stubGlobal(
  "IntersectionObserver",
  class {
    observe() {}
    disconnect() {}
    unobserve() {}
  },
);

import { Route } from "@/routes/c.$slug";

function screenMenu() {
  const Component = Route.options.component as React.ComponentType;
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <Component />
    </QueryClientProvider>,
  );
}

describe("Cardápio multilíngue", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  beforeEach(() => {
    queryState.errorTable = "";
    products[0]!.modifiers = [
      { group: "Tamanho", options: [{ name: "Grande", price_cents: 200 }] },
    ];
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        observe() {}
        disconnect() {}
        unobserve() {}
      },
    );
    localStorage.clear();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const text = new URL(String(input)).searchParams.get("q") ?? "";
      return {
        ok: true,
        json: async () => ({
          responseData: { translatedText: translated[text] ?? text },
          responseStatus: 200,
        }),
      } as Response;
    });
  });

  it.each(["public_menu", "public_menu_children", "public_menu_products"])(
    "mostra falha recuperável em %s sem alegar que o restaurante não existe",
    async (table) => {
      queryState.errorTable = table;
      screenMenu();
      expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível carregar");
      expect(screen.queryByText("Estabelecimento não encontrado.")).not.toBeInTheDocument();
      queryState.errorTable = "";
      fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
      expect(await screen.findByRole("button", { name: "Explorar cardápio" })).toBeInTheDocument();
    },
  );

  it.each(["single", "multiple"] as const)(
    "respeita seleção %s sem apagar outros grupos nem somar opções substituídas",
    async (mode) => {
      products[0]!.modifiers = [
        {
          group: "Proteína",
          selection_mode: mode,
          options: [
            { name: "Frango", price_cents: 300 },
            { name: "Camarão", price_cents: 800 },
          ],
        },
        { group: "Extras", options: [{ name: "Queijo", price_cents: 200 }] },
      ];
      screenMenu();
      fireEvent.click(await screen.findByRole("button", { name: "Explorar cardápio" }));
      fireEvent.click(await screen.findByRole("button", { name: "Personalizar" }));
      fireEvent.click(screen.getByRole("button", { name: /Queijo/ }));
      fireEvent.click(screen.getByRole("button", { name: /Frango/ }));
      fireEvent.click(screen.getByRole("button", { name: /Camarão/ }));
      expect(screen.getByRole("button", { name: /Frango/ })).toHaveAttribute(
        "aria-pressed",
        mode === "single" ? "false" : "true",
      );
      expect(screen.getByRole("button", { name: /Camarão/ })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(screen.getByRole("button", { name: /Queijo/ })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(screen.getByText(mode === "single" ? /23,00/ : /26,00/)).toBeInTheDocument();
    },
  );

  it("troca a UI e traduz os pratos/opções sem mudar o cálculo", async () => {
    screenMenu();
    await screen.findByRole("button", { name: "Explorar cardápio" });
    fireEvent.click(screen.getByRole("button", { name: /Idioma/ }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "English" }));
    expect(screen.getByRole("button", { name: "Explore menu" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Explore menu" }));
    expect(await screen.findByText("Breakfast coffee")).toBeInTheDocument();
    expect(screen.getByText("Fresh milk")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Customize" }));
    fireEvent.click(await screen.findByRole("button", { name: /Large/ }));

    expect(screen.getByText("Make it your own")).toBeInTheDocument();
    expect(screen.getByText("R$15.00")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Call the team" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Language: English" }));
    expect(screen.getByRole("menu")).toHaveStyle({ right: "5.5rem" });
  });
});
