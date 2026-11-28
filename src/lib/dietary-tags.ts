import { MENU_LOCALES, type MenuLocale } from "./menu-i18n";

export const DIETARY_TAGS = [
  "lactose_free",
  "gluten_free",
  "vegetarian_option",
  "alcohol_free",
  "alcohol_free_option",
] as const;

export type DietaryTag = (typeof DIETARY_TAGS)[number];

const labels: Record<DietaryTag, readonly string[]> = {
  lactose_free: [
    "Zero lactose",
    "Lactose-free",
    "Sans lactose",
    "Senza lattosio",
    "Sin lactosa",
    "Без лактозы",
    "无乳糖",
  ],
  gluten_free: [
    "Livre de glúten",
    "Gluten-free",
    "Sans gluten",
    "Senza glutine",
    "Sin gluten",
    "Без глютена",
    "无麸质",
  ],
  vegetarian_option: [
    "Opção vegetariana",
    "Vegetarian option",
    "Option végétarienne",
    "Opzione vegetariana",
    "Opción vegetariana",
    "Вегетарианский вариант",
    "可选素食",
  ],
  alcohol_free: [
    "Sem álcool",
    "Alcohol-free",
    "Sans alcool",
    "Senza alcol",
    "Sin alcohol",
    "Без алкоголя",
    "无酒精",
  ],
  alcohol_free_option: [
    "Opção sem álcool",
    "Alcohol-free option",
    "Option sans alcool",
    "Opzione senza alcol",
    "Opción sin alcohol",
    "Вариант без алкоголя",
    "可选无酒精",
  ],
};

/** Somente marcações cadastradas explicitamente; nunca deduzir pelos ingredientes. */
export function parseDietaryTags(value: unknown): DietaryTag[] {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(
      value.filter(
        (tag): tag is DietaryTag =>
          typeof tag === "string" && (DIETARY_TAGS as readonly string[]).includes(tag),
      ),
    ),
  ];
}

export function dietaryTagLabel(tag: DietaryTag, locale: MenuLocale = "pt-BR") {
  return labels[tag][MENU_LOCALES.indexOf(locale)] ?? labels[tag][0]!;
}
