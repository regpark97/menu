import { Leaf, MilkOff, WheatOff, WineOff } from "lucide-react";
import { dietaryTagLabel, parseDietaryTags, type DietaryTag } from "@/lib/dietary-tags";
import type { MenuLocale } from "@/lib/menu-i18n";

const icons = {
  lactose_free: MilkOff,
  gluten_free: WheatOff,
  vegetarian_option: Leaf,
  alcohol_free: WineOff,
  alcohol_free_option: WineOff,
} satisfies Record<DietaryTag, typeof Leaf>;

export function ProductDietaryBadges({
  tags,
  locale = "pt-BR",
}: {
  tags: unknown;
  locale?: MenuLocale;
}) {
  const selected = parseDietaryTags(tags);
  if (!selected.length) return null;
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {selected.map((tag) => {
        const Icon = icons[tag];
        return (
          <span
            key={tag}
            className="glass inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium text-foreground"
          >
            <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {dietaryTagLabel(tag, locale)}
          </span>
        );
      })}
    </div>
  );
}
