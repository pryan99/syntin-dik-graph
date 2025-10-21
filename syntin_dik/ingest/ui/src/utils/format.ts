export const toRecipeKey = (recipe: string | null | undefined) => (recipe || "").toLowerCase();

export const formatRecipeLabel = (recipe: string | null | undefined) => {
  const value = toRecipeKey(recipe);
  if (!value) {
    return "Unspecified";
  }
  return value
    .split("-")
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(" + ");
};

export const formatTimestamp = (timestamp?: number | string | null) => {
  if (!timestamp) {
    return null;
  }
  const value = typeof timestamp === "string" ? Number(timestamp) : timestamp;
  if (!Number.isFinite(value)) {
    return null;
  }
  return new Date(value * 1000).toISOString();
};
