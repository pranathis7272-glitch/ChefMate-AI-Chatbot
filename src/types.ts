export type DietaryPreference = 'All' | 'Vegetarian' | 'Vegan' | 'Eggetarian' | 'Non-vegetarian';

export type CuisinePreference =
  | 'All'
  | 'Indian'
  | 'Italian'
  | 'Greek'
  | 'Peruvian'
  | 'Portuguese'
  | 'Spanish'
  | 'Japanese'
  | 'Turkish'
  | 'Chinese'
  | 'French'
  | 'Indonesian';

export type RecipeCategory = 'Breakfast' | 'Lunch' | 'Dinner' | 'Snacks' | 'Desserts' | 'Healthy Meals';

export interface IngredientItem {
  item: string;
  quantity: string;
  inPantry?: boolean;
}

export interface EstimatedCost {
  amount: string;
  perServing: string;
  note: string;
}

export interface NutritionEstimate {
  calories: string;
  protein: string;
  carbs: string;
  fats: string;
}

export interface Recipe {
  id: string;
  name: string;
  tagline: string;
  category: RecipeCategory;
  cuisine?: string;
  prepTime: string;
  cookTime: string;
  totalTime: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  servings: number;
  estimatedCost: EstimatedCost;
  matchedIngredients?: string[];
  missingIngredients?: string[];
  ingredientsList: IngredientItem[];
  instructions: string[];
  cookingTips: string[];
  budgetSavingHack?: string;
  dietaryTags: string[];
  nutritionEstimate?: NutritionEstimate;
  imageUrl: string;
  imageKeyword?: string;
  galleryImages?: string[];
  isCustomGenerated?: boolean;
}

export interface ChatMessage {
  id: string;
  sender: 'user' | 'chef';
  text: string;
  timestamp: string;
  suggestedRecipes?: Recipe[];
  quickActions?: string[];
}
