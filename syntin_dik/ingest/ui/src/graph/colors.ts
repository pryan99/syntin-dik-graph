const RECIPE_COLORS: Record<string, string> = {
  email: "#2563eb",
  phone: "#0f766e",
  name: "#7c3aed",
  "name-email": "#22d3ee",
  "email-phone": "#f59e0b",
  "name-phone": "#ec4899",
  "name-email-phone": "#84cc16",
};

export const colorForRecipe = (recipe: string | null | undefined) => {
  if (!recipe) {
    return "#94a3b8";
  }
  return RECIPE_COLORS[recipe.toLowerCase()] ?? "#94a3b8";
};

export const recipePalette = () => ({ ...RECIPE_COLORS });
