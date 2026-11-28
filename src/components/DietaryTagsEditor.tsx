import { DIETARY_TAGS, dietaryTagLabel, type DietaryTag } from "@/lib/dietary-tags";

export function DietaryTagsEditor({
  value,
  onChange,
}: {
  value: DietaryTag[];
  onChange: (value: DietaryTag[]) => void;
}) {
  return (
    <fieldset className="mt-4 rounded-xl border border-border p-3">
      <legend className="px-1 text-xs font-medium">Selos do cardápio</legend>
      <p className="mb-3 text-xs text-muted-foreground">
        Marque apenas as informações confirmadas pelo estabelecimento.
      </p>
      <div className="flex flex-wrap gap-x-4 gap-y-3">
        {DIETARY_TAGS.map((tag) => (
          <label key={tag} className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={value.includes(tag)}
              onChange={(event) =>
                onChange(
                  event.target.checked ? [...value, tag] : value.filter((item) => item !== tag),
                )
              }
              className="h-4 w-4 accent-primary"
            />
            {dietaryTagLabel(tag)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
