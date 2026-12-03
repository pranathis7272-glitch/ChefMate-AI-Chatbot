/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Utensils,
  Sparkles,
  Search,
  Heart,
  Clock,
  Users,
  DollarSign,
  ChefHat,
  Flame,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  BookOpen,
  ArrowRight,
  Plus,
  X,
  Send,
  Printer,
  RefreshCw,
  SlidersHorizontal,
  Info,
  ShoppingBag,
  ListOrdered,
  ChevronLeft,
  ChevronRight,
  Camera
} from 'lucide-react';
import { Recipe, DietaryPreference, CuisinePreference, RecipeCategory, ChatMessage } from './types';
import { POPULAR_RECIPES, COMMON_INGREDIENTS, FOOD_IMAGE_MAP, CUISINE_OPTIONS, getRecipeImage, getRecipeGallery, FALLBACK_FOOD_SVG } from './data/recipes';

function matchesDietaryFilter(recipe: Recipe, diet: DietaryPreference): boolean {
  if (diet === 'All') return true;
  return recipe.dietaryTags.some(t => t.toLowerCase() === diet.toLowerCase());
}

function matchesCuisineFilter(recipe: Recipe, cuisine: CuisinePreference): boolean {
  if (cuisine === 'All') return true;
  return (recipe.cuisine || '').toLowerCase() === cuisine.toLowerCase();
}

function normalizeIngredientStem(raw: string): string {
  let s = raw.toLowerCase().trim().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.endsWith('oes')) s = s.slice(0, -2);
  else if (s.endsWith('ies')) s = s.slice(0, -3) + 'y';
  else if (s.endsWith('s') && !s.endsWith('ss') && s.length > 3) s = s.slice(0, -1);
  return s;
}

function ingredientMatchesText(ingredient: string, text: string): boolean {
  const stem = normalizeIngredientStem(ingredient);
  if (!stem) return false;
  const escaped = stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = stem.endsWith('y') && stem.length > 3
    ? `\\b${escaped.slice(0, -1)}(?:y|ies)\\b`
    : `\\b${escaped}(?:e?s)?\\b`;
  return new RegExp(pattern, 'i').test(text);
}

function findCuratedRecipesForIngredients(
  parsedIngredients: string[],
  dietary: DietaryPreference,
  cuisine: CuisinePreference,
  allergiesText: string,
  excludedDishNames: Set<string>
): Recipe[] {
  const allergyTerms = allergiesText
    .split(',')
    .map(a => a.trim().toLowerCase())
    .filter(Boolean);

  const normalizeName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  const matches: Array<{ recipe: Recipe; matchCount: number; missingCount: number }> = [];

  for (const recipe of POPULAR_RECIPES) {
    if (!matchesDietaryFilter(recipe, dietary)) continue;
    if (!matchesCuisineFilter(recipe, cuisine)) continue;
    if (excludedDishNames.has(normalizeName(recipe.name))) continue;

    const fullSearchBlob = [
      recipe.name,
      recipe.tagline,
      ...(recipe.ingredientsList || []).map(i => i.item),
    ].join(' | ');

    if (allergyTerms.some(term => ingredientMatchesText(term, fullSearchBlob))) {
      continue;
    }

    const matchedUserIngredients = parsedIngredients.filter(ing =>
      ingredientMatchesText(ing, fullSearchBlob)
    );

    if (matchedUserIngredients.length === 0) continue;

    const updatedIngredientsList = (recipe.ingredientsList || []).map(item => ({
      ...item,
      inPantry: parsedIngredients.some(ing => ingredientMatchesText(ing, item.item)),
    }));

    const missingIngredients = updatedIngredientsList
      .filter(i => !i.inPantry)
      .map(i => i.item);

    matches.push({
      recipe: {
        ...recipe,
        matchedIngredients: matchedUserIngredients,
        missingIngredients,
        ingredientsList: updatedIngredientsList,
      },
      matchCount: matchedUserIngredients.length,
      missingCount: missingIngredients.length,
    });
  }

  matches.sort((a, b) => {
    if (b.matchCount !== a.matchCount) return b.matchCount - a.matchCount;
    return a.missingCount - b.missingCount;
  });

  return matches.map(m => m.recipe);
}

function scaleQuantityStr(quantityStr: string, multiplier: number): string {
  if (multiplier === 1) return quantityStr;
  const match = quantityStr.match(/^([\d./]+)\s*(.*)$/);
  if (!match) return `${quantityStr} (x${multiplier})`;
  const numPart = match[1];
  const unitPart = match[2];

  let num = parseFloat(numPart);
  if (numPart.includes('/')) {
    const [n, d] = numPart.split('/');
    num = parseFloat(n) / parseFloat(d);
  }
  if (isNaN(num)) return `${quantityStr} (x${multiplier})`;
  const scaled = Math.round(num * multiplier * 10) / 10;
  return `${scaled} ${unitPart}`.trim();
}

function parseRecipePerServingUsd(recipe: Recipe): number {
  const perMatch = recipe.estimatedCost?.perServing?.match(/\$([\d.]+)/);
  if (perMatch) {
    const val = parseFloat(perMatch[1]);
    if (!isNaN(val) && val > 0) return val;
  }
  const totalMatch = recipe.estimatedCost?.amount?.match(/\$([\d.]+)/);
  if (totalMatch) {
    const val = parseFloat(totalMatch[1]);
    if (!isNaN(val) && val > 0) return val / Math.max(recipe.servings || 2, 1);
  }
  return 2.0;
}

function scaleRecipeForBudgetServings(recipe: Recipe, targetServings: number): Recipe {
  const baseServings = Math.max(recipe.servings || 2, 1);
  const ratio = targetServings / baseServings;
  const perServingUsd = parseRecipePerServingUsd(recipe);
  const totalUsd = perServingUsd * targetServings;
  const perServingInr = Math.round(perServingUsd * 33);
  const totalInr = Math.round(totalUsd * 33);

  return {
    ...recipe,
    servings: targetServings,
    ingredientsList: (recipe.ingredientsList || []).map(item => ({
      ...item,
      quantity: scaleQuantityStr(item.quantity, ratio),
    })),
    estimatedCost: {
      amount: `~$${totalUsd.toFixed(2)} (~₹${totalInr})`,
      perServing: `~$${perServingUsd.toFixed(2)} (~₹${perServingInr}) per serving`,
      note: `Approximate estimate for ${targetServings} ${targetServings === 1 ? 'person' : 'people'} (prices vary by location and season).`,
    },
    budgetSavingHack:
      recipe.budgetSavingHack ||
      `Uses affordable pantry staples in ${recipe.cuisine || 'home'} cooking—buy base grains, spices, and seasonal produce in bulk to stretch ${targetServings} ${targetServings === 1 ? 'serving' : 'servings'} even further.`,
  };
}

function findCuratedBudgetRecipes(
  budgetTier: string,
  targetServings: number,
  dietary: DietaryPreference,
  cuisine: CuisinePreference
): Recipe[] {
  const pool = POPULAR_RECIPES.filter(
    r => matchesDietaryFilter(r, dietary) && matchesCuisineFilter(r, cuisine)
  );

  const sortedByCost = [...pool].sort(
    (a, b) => parseRecipePerServingUsd(a) - parseRecipePerServingUsd(b)
  );

  const isSuperSaver = budgetTier.toLowerCase().includes('super saver') || budgetTier.includes('$3');
  const isEveryday = budgetTier.toLowerCase().includes('everyday') || budgetTier.includes('$5');
  const perServingCap = isSuperSaver ? 1.85 : isEveryday ? 2.65 : 5.0;

  let filtered = sortedByCost.filter(r => parseRecipePerServingUsd(r) <= perServingCap);
  if (filtered.length < 3) {
    filtered = sortedByCost;
  }

  const limit = cuisine === 'All' ? 9 : 6;
  return filtered.slice(0, limit).map(r => scaleRecipeForBudgetServings(r, targetServings));
}

function enrichBatchWithUniqueImages(recipes: Recipe[], prefix: string): Recipe[] {
  const usedUrls = new Set<string>();
  const fallbackPool = [
    FOOD_IMAGE_MAP.biryani,
    FOOD_IMAGE_MAP.pasta,
    FOOD_IMAGE_MAP.greek_salad,
    FOOD_IMAGE_MAP.ceviche,
    FOOD_IMAGE_MAP.paella,
    FOOD_IMAGE_MAP.ramen,
    FOOD_IMAGE_MAP.sushi,
    FOOD_IMAGE_MAP.kebab,
    FOOD_IMAGE_MAP.dumplings,
    FOOD_IMAGE_MAP.noodles,
    FOOD_IMAGE_MAP.ratatouille,
    FOOD_IMAGE_MAP.croissant,
    FOOD_IMAGE_MAP.nasi_goreng,
    FOOD_IMAGE_MAP.satay,
    FOOD_IMAGE_MAP.pastel_nata,
    FOOD_IMAGE_MAP.dal,
    FOOD_IMAGE_MAP.risotto,
    FOOD_IMAGE_MAP.paneer,
    FOOD_IMAGE_MAP.souvlaki,
    FOOD_IMAGE_MAP.lomo,
    FOOD_IMAGE_MAP.seafood_portuguese,
    FOOD_IMAGE_MAP.tapas_patatas,
    FOOD_IMAGE_MAP.meze,
    FOOD_IMAGE_MAP.shakshuka,
    FOOD_IMAGE_MAP.kung_pao,
    FOOD_IMAGE_MAP.quiche,
    FOOD_IMAGE_MAP.rendang,
    FOOD_IMAGE_MAP.gado,
    FOOD_IMAGE_MAP.pesto_pasta,
    FOOD_IMAGE_MAP.chana,
    FOOD_IMAGE_MAP.minestrone,
    FOOD_IMAGE_MAP.dosa,
    FOOD_IMAGE_MAP.bruschetta,
    FOOD_IMAGE_MAP.curry,
    FOOD_IMAGE_MAP.lasagna,
    FOOD_IMAGE_MAP.samosa,
    FOOD_IMAGE_MAP.focaccia,
    FOOD_IMAGE_MAP.vegan_bowl,
    FOOD_IMAGE_MAP.caprese,
    FOOD_IMAGE_MAP.kheer,
    FOOD_IMAGE_MAP.tiramisu,
    FOOD_IMAGE_MAP.baklava,
    FOOD_IMAGE_MAP.tart_pastry,
  ];

  return recipes.map((r, idx) => {
    let img = getRecipeImage(r.imageKeyword, r.category, r.name, r.dietaryTags);
    if (usedUrls.has(img)) {
      const alt = fallbackPool.find(u => !usedUrls.has(u));
      if (alt) img = alt;
    }
    usedUrls.add(img);
    return {
      ...r,
      id: r.id || `${prefix}-${Date.now()}-${idx}`,
      imageUrl: img,
      isCustomGenerated: true,
    };
  });
}

export default function App() {
  // Navigation State
  const [activeTab, setActiveTab] = useState<'home' | 'find' | 'categories' | 'chat' | 'budget' | 'favourites' | 'about'>('home');

  // Home Recommendations Filter State
  const [homeCuisine, setHomeCuisine] = useState<CuisinePreference>('All');
  const [homeDietary, setHomeDietary] = useState<DietaryPreference>('All');
  const [showAllHome, setShowAllHome] = useState(false);

  // Pantry & Recipe Finder State
  const [ingredientsText, setIngredientsText] = useState('Rice, Tomato, Onion, Potato');
  const [ingredients, setIngredients] = useState<string[]>(['Rice', 'Tomato', 'Onion', 'Potato']);
  const [finderDietary, setFinderDietary] = useState<DietaryPreference>('All');
  const [finderCuisine, setFinderCuisine] = useState<CuisinePreference>('All');
  const [finderAllergies, setFinderAllergies] = useState('');
  const [finderServings, setFinderServings] = useState<number>(2);
  const [finderLoading, setFinderLoading] = useState(false);
  const [finderLoadingMore, setFinderLoadingMore] = useState(false);
  const [finderResults, setFinderResults] = useState<Recipe[]>([]);
  const [finderError, setFinderError] = useState<string | null>(null);
  const [finderValidationMsg, setFinderValidationMsg] = useState<string | null>(null);
  const seenFinderDishesRef = useRef<Array<{ queryKey: string; names: string[] }>>([]);

  // Categories State
  const [selectedCategory, setSelectedCategory] = useState<RecipeCategory>('Breakfast');
  const [categoryDietary, setCategoryDietary] = useState<DietaryPreference>('All');
  const [categoryCuisine, setCategoryCuisine] = useState<CuisinePreference>('All');
  const [categoryRecipes, setCategoryRecipes] = useState<Recipe[]>([]);
  const [categoryLoading, setCategoryLoading] = useState(false);
  const [categoryError, setCategoryError] = useState<string | null>(null);

  // Budget State
  const [budgetTier, setBudgetTier] = useState<string>('Everyday (< $5 / ~₹150)');
  const [budgetServings, setBudgetServings] = useState<number>(2);
  const [budgetDietary, setBudgetDietary] = useState<DietaryPreference>('All');
  const [budgetCuisine, setBudgetCuisine] = useState<CuisinePreference>('All');
  const [budgetLoading, setBudgetLoading] = useState(false);
  const [budgetResults, setBudgetResults] = useState<Recipe[]>([]);
  const [budgetError, setBudgetError] = useState<string | null>(null);

  // Favourites State (LocalStorage)
  const [favourites, setFavourites] = useState<Recipe[]>(() => {
    try {
      const stored = localStorage.getItem('chefmate_favourites');
      if (stored) {
        const parsed = JSON.parse(stored) as Recipe[];
        return parsed.map(r => ({
          ...r,
          imageUrl:
            !r.imageUrl || r.imageUrl.includes('1621996346565-e3d5d6281691')
              ? getRecipeImage(r.imageKeyword, r.category, r.name, r.dietaryTags)
              : r.imageUrl,
        }));
      }
      return [POPULAR_RECIPES[0], POPULAR_RECIPES[1]];
    } catch {
      return [POPULAR_RECIPES[0], POPULAR_RECIPES[1]];
    }
  });
  const [favouriteFilter, setFavouriteFilter] = useState('');

  // Chat State
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'chef',
      text: "👋 Welcome to ChefMate! I'm your personal AI cooking assistant.\n\nTell me what ingredients you have at home, or ask me for Indian, Italian, Vegan, or everyday recipes and cooking tips!",
      timestamp: 'Just now',
      quickActions: [
        'Give me a vegan Indian dinner recipe',
        'Suggest an authentic Italian pasta recipe',
        'What can I cook with potatoes and onions?',
        'Suggest a healthy breakfast'
      ]
    }
  ]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatDietary, setChatDietary] = useState<DietaryPreference>('All');
  const [chatCuisine, setChatCuisine] = useState<CuisinePreference>('All');

  // Modal Recipe State
  const [activeRecipeModal, setActiveRecipeModal] = useState<Recipe | null>(null);
  const [modalServingMultiplier, setModalServingMultiplier] = useState<number>(1);
  const [checkedIngredients, setCheckedIngredients] = useState<Record<string, boolean>>({});
  const [activeModalImageIndex, setActiveModalImageIndex] = useState<number>(0);
  const [modalRelatedAiDishes, setModalRelatedAiDishes] = useState<Recipe[]>([]);
  const [modalRelatedLoading, setModalRelatedLoading] = useState<boolean>(false);
  const [modalRelatedError, setModalRelatedError] = useState<string | null>(null);
  const modalScrollRef = useRef<HTMLDivElement | null>(null);

  // Assistant Follow-up inside modal
  const [assistantQuestion, setAssistantQuestion] = useState('');
  const [assistantAnswer, setAssistantAnswer] = useState<string | null>(null);
  const [assistantLoading, setAssistantLoading] = useState(false);

  // Hero Quick Search
  const [heroSearchText, setHeroSearchText] = useState('');

  // Persist favourites to local storage
  useEffect(() => {
    try {
      localStorage.setItem('chefmate_favourites', JSON.stringify(favourites));
    } catch (e) {
      console.error('Failed to save favourites to localStorage', e);
    }
  }, [favourites]);

  // Reset expanded Home grid when filter changes
  useEffect(() => {
    setShowAllHome(false);
  }, [homeCuisine, homeDietary]);

  // Filtered Home recommendations (curated Indian, Indonesian & all 11 global cuisines)
  const filteredHomeRecipes = useMemo(() => {
    return POPULAR_RECIPES.filter(
      r => matchesCuisineFilter(r, homeCuisine) && matchesDietaryFilter(r, homeDietary)
    );
  }, [homeCuisine, homeDietary]);

  const visibleHomeRecipes = useMemo(() => {
    if (homeCuisine !== 'All' || showAllHome) return filteredHomeRecipes;
    return filteredHomeRecipes.slice(0, 12);
  }, [filteredHomeRecipes, homeCuisine, showAllHome]);

  // Load category recipes matching Category + Dietary + Cuisine; auto-fetch AI recipes if a combo has no static match
  useEffect(() => {
    const matches = POPULAR_RECIPES.filter(
      r =>
        r.category.toLowerCase() === selectedCategory.toLowerCase() &&
        matchesDietaryFilter(r, categoryDietary) &&
        matchesCuisineFilter(r, categoryCuisine)
    );
    setCategoryError(null);
    if (matches.length > 0) {
      setCategoryRecipes(matches);
    } else {
      setCategoryRecipes([]);
      if (activeTab === 'categories') {
        void fetchCategoryFromAI(selectedCategory, categoryDietary, categoryCuisine);
      }
    }
  }, [selectedCategory, categoryDietary, categoryCuisine, activeTab]);

  // Keep Budget-Friendly Recipes instantly populated and accurately scaled for any Budget, Diet, Cuisine, and People count
  useEffect(() => {
    if (activeTab === 'budget') {
      setBudgetError(null);
      setBudgetResults(
        findCuratedBudgetRecipes(budgetTier, budgetServings, budgetDietary, budgetCuisine)
      );
    }
  }, [activeTab, budgetTier, budgetServings, budgetDietary, budgetCuisine]);

  // Toggle Favourite
  const toggleFavourite = (recipe: Recipe, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setFavourites(prev => {
      const exists = prev.some(r => r.id === recipe.id);
      if (exists) {
        return prev.filter(r => r.id !== recipe.id);
      } else {
        return [recipe, ...prev];
      }
    });
  };

  const isFavourite = (recipeId: string) => favourites.some(r => r.id === recipeId);

  // Parse comma-separated ingredients into array
  const parseIngredientsText = (text: string): string[] => {
    return text
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
  };

  // Add individual ingredient chip
  const addIngredientChip = (item: string) => {
    const trimmed = item.trim();
    if (!trimmed) return;
    const currentList = parseIngredientsText(ingredientsText);
    if (!currentList.some(i => i.toLowerCase() === trimmed.toLowerCase())) {
      const updated = [...currentList, trimmed];
      setIngredients(updated);
      setIngredientsText(updated.join(', '));
      setFinderValidationMsg(null);
    }
  };

  // Remove individual ingredient chip
  const removeIngredientChip = (item: string) => {
    const currentList = parseIngredientsText(ingredientsText);
    const updated = currentList.filter(i => i.toLowerCase() !== item.toLowerCase());
    setIngredients(updated);
    setIngredientsText(updated.join(', '));
  };

  // Handle Find Recipes button click (optionally accepts override text & cuisine from Hero/Quick Combos)
  const handleFindRecipes = async (overrideText?: string, cuisineOverride?: CuisinePreference) => {
    const sourceText = typeof overrideText === 'string' ? overrideText : ingredientsText;
    const activeCuisine = cuisineOverride || finderCuisine;
    const parsed = parseIngredientsText(sourceText);

    // Validate input
    if (parsed.length === 0) {
      setFinderValidationMsg('Please enter at least one ingredient (e.g. Rice, Tomato, Onion, Potato) or a dish name to find recipes.');
      setFinderResults([]);
      setFinderError(null);
      return;
    }

    const normalizeDishName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const currentQueryKey = `${parsed.map(s => s.toLowerCase()).sort().join('|')}::${finderDietary}::${activeCuisine}::${finderAllergies.trim().toLowerCase()}`;
    const otherQueryDishNames = Array.from(
      new Set(
        seenFinderDishesRef.current
          .filter(entry => entry.queryKey !== currentQueryKey)
          .flatMap(entry => entry.names)
      )
    ).slice(-40);
    const excludedNormSet = new Set(otherQueryDishNames.map(normalizeDishName));

    // Step 1: Instantly collect ALL matching recipes from our 134-recipe curated collection
    const curatedMatches = findCuratedRecipesForIngredients(
      parsed,
      finderDietary,
      activeCuisine,
      finderAllergies,
      excludedNormSet
    );

    setFinderValidationMsg(null);
    setFinderLoading(true);
    setFinderError(null);
    setFinderResults(curatedMatches);

    // Step 2: Concurrently fetch 5-6 additional AI recipes tailored specifically to these ingredients
    const aiExclusions = Array.from(
      new Set([...otherQueryDishNames, ...curatedMatches.map(r => r.name)])
    ).slice(0, 50);

    try {
      const res = await fetch('/api/recipes/by-ingredients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ingredients: parsed,
          dietaryPreference: finderDietary,
          cuisine: activeCuisine,
          allergies: finderAllergies,
          servings: finderServings,
          excludeRecipes: aiExclusions,
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'The AI recipe generator is currently unavailable. Please try again.');
      }

      if (data.recipes && Array.isArray(data.recipes) && data.recipes.length > 0) {
        const curatedNormSet = new Set(curatedMatches.map(r => normalizeDishName(r.name)));
        const nonOverlappingAi = data.recipes.filter((r: Recipe) => {
          const norm = normalizeDishName(r.name || '');
          return norm && !excludedNormSet.has(norm) && !curatedNormSet.has(norm);
        });
        const enrichedAi = enrichBatchWithUniqueImages(
          nonOverlappingAi.length > 0 ? nonOverlappingAi : [],
          'gen'
        );

        const combined = [...curatedMatches, ...enrichedAi].sort((a, b) => {
          const diff = (b.matchedIngredients?.length || 0) - (a.matchedIngredients?.length || 0);
          if (diff !== 0) return diff;
          return (b.isCustomGenerated ? 1 : 0) - (a.isCustomGenerated ? 1 : 0);
        });

        setFinderResults(combined);

        const returnedNames = combined.map(r => r.name).filter(Boolean);
        seenFinderDishesRef.current = [
          ...seenFinderDishesRef.current.filter(entry => entry.queryKey !== currentQueryKey),
          { queryKey: currentQueryKey, names: returnedNames },
        ].slice(-12);
      } else if (curatedMatches.length === 0) {
        throw new Error('No recipes could be generated with the given input. Please try different ingredients or a dish name.');
      }
    } catch (err: any) {
      console.error('Finder error:', err);
      if (curatedMatches.length > 0) {
        const returnedNames = curatedMatches.map(r => r.name).filter(Boolean);
        seenFinderDishesRef.current = [
          ...seenFinderDishesRef.current.filter(entry => entry.queryKey !== currentQueryKey),
          { queryKey: currentQueryKey, names: returnedNames },
        ].slice(-12);
        setFinderError(
          `Showing ${curatedMatches.length} matching recipes from our curated kitchen collection. Additional AI recipes could not be loaded right now (${err.message || 'temporary service busy'}).`
        );
      } else {
        setFinderError(err.message || 'The AI recipe service is currently unavailable. Please check back shortly.');
      }
    } finally {
      setFinderLoading(false);
    }
  };

  // Generate even more unique AI recipes for the currently entered ingredients
  const handleGenerateMoreFinderRecipes = async () => {
    const parsed = parseIngredientsText(ingredientsText);
    if (parsed.length === 0 || finderLoadingMore) return;

    setFinderLoadingMore(true);
    setFinderError(null);

    const normalizeDishName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const currentQueryKey = `${parsed.map(s => s.toLowerCase()).sort().join('|')}::${finderDietary}::${finderCuisine}::${finderAllergies.trim().toLowerCase()}`;
    const existingNames = finderResults.map(r => r.name).filter(Boolean);
    const otherQueryDishNames = seenFinderDishesRef.current
      .filter(entry => entry.queryKey !== currentQueryKey)
      .flatMap(entry => entry.names);
    const excludeList = Array.from(new Set([...existingNames, ...otherQueryDishNames])).slice(-50);

    try {
      const res = await fetch('/api/recipes/by-ingredients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ingredients: parsed,
          dietaryPreference: finderDietary,
          cuisine: finderCuisine,
          allergies: finderAllergies,
          servings: finderServings,
          excludeRecipes: excludeList,
        })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Unable to generate more recipes right now.');
      }
      if (data.recipes && Array.isArray(data.recipes) && data.recipes.length > 0) {
        const excludeNorm = new Set(excludeList.map(normalizeDishName));
        const fresh = data.recipes.filter(
          (r: Recipe) => !excludeNorm.has(normalizeDishName(r.name || ''))
        );
        const enriched = enrichBatchWithUniqueImages(fresh, 'genmore');
        const updated = [...finderResults, ...enriched];
        setFinderResults(updated);
        seenFinderDishesRef.current = [
          ...seenFinderDishesRef.current.filter(entry => entry.queryKey !== currentQueryKey),
          { queryKey: currentQueryKey, names: updated.map(r => r.name).filter(Boolean) },
        ].slice(-12);
      }
    } catch (err: any) {
      setFinderError(err.message || 'Unable to load additional AI recipes right now.');
    } finally {
      setFinderLoadingMore(false);
    }
  };

  // Trigger Find Recipes directly from Home Search or Quick Combos
  const launchFindFromHome = (rawInput: string, cuisineOverride?: CuisinePreference) => {
    const cleaned = rawInput.trim();
    if (cuisineOverride) setFinderCuisine(cuisineOverride);
    if (cleaned) {
      setIngredientsText(cleaned);
      setIngredients(parseIngredientsText(cleaned));
      setActiveTab('find');
      void handleFindRecipes(cleaned, cuisineOverride);
    } else {
      setActiveTab('find');
      void handleFindRecipes(ingredientsText, cuisineOverride);
    }
  };

  // Category AI Generator
  const fetchCategoryFromAI = async (
    cat: RecipeCategory = selectedCategory,
    diet: DietaryPreference = categoryDietary,
    cuisine: CuisinePreference = categoryCuisine
  ) => {
    setCategoryLoading(true);
    setCategoryError(null);
    try {
      const res = await fetch('/api/recipes/by-category', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: cat,
          dietaryPreference: diet,
          cuisine
        })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate category recipes.');
      }
      if (data.recipes && Array.isArray(data.recipes) && data.recipes.length > 0) {
        setCategoryRecipes(enrichBatchWithUniqueImages(data.recipes, 'cat'));
      } else {
        throw new Error('No recipes were returned. Please try again.');
      }
    } catch (err: any) {
      console.error(err);
      setCategoryError(err.message || 'Unable to reach AI recipe generator right now.');
    } finally {
      setCategoryLoading(false);
    }
  };

  const handleGenerateCategoryFromAI = () => {
    void fetchCategoryFromAI(selectedCategory, categoryDietary, categoryCuisine);
  };

  // Budget AI + Curated Generator (always works across all options, cuisines, and people counts)
  const handleGenerateBudgetRecipes = async () => {
    const curatedBudget = findCuratedBudgetRecipes(
      budgetTier,
      budgetServings,
      budgetDietary,
      budgetCuisine
    );
    setBudgetLoading(true);
    setBudgetError(null);
    setBudgetResults(curatedBudget);

    try {
      const res = await fetch('/api/recipes/by-budget', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          budgetDescription: budgetTier,
          servings: budgetServings,
          dietaryPreference: budgetDietary,
          cuisine: budgetCuisine
        })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate budget recipes.');
      }
      if (data.recipes && Array.isArray(data.recipes) && data.recipes.length > 0) {
        const normalizeName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        const curatedSet = new Set(curatedBudget.map(r => normalizeName(r.name)));
        const uniqueAi = (data.recipes as Recipe[]).filter(
          r => r?.name && !curatedSet.has(normalizeName(r.name))
        );
        const enrichedAi = enrichBatchWithUniqueImages(uniqueAi, 'bud').map(r => ({
          ...r,
          servings: budgetServings,
        }));
        setBudgetResults([...enrichedAi, ...curatedBudget]);
      } else if (curatedBudget.length === 0) {
        throw new Error('No budget recipes were returned. Please try again.');
      }
    } catch (err: any) {
      console.error(err);
      // Keep curated scaled budget dishes cleanly displayed without high-demand error interruptions
      if (curatedBudget.length === 0) {
        setBudgetError(err.message || 'Unable to generate budget recipes right now. Please try again.');
      }
    } finally {
      setBudgetLoading(false);
    }
  };

  // Chat message send
  const handleSendChatMessage = async (presetText?: string) => {
    const textToSend = presetText || chatInput.trim();
    if (!textToSend || chatLoading) return;

    const userMsg: ChatMessage = {
      id: Date.now().toString(),
      sender: 'user',
      text: textToSend,
      timestamp: 'Just now'
    };

    setChatMessages(prev => [...prev, userMsg]);
    if (!presetText) setChatInput('');
    setChatLoading(true);

    try {
      const history = chatMessages.slice(-6).map(m => ({
        role: m.sender === 'user' ? 'user' : 'model',
        text: m.text
      }));

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: textToSend,
          history,
          dietaryPreference: chatDietary,
          cuisine: chatCuisine
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to process message');
      }

      const suggestedRecipes: Recipe[] = Array.isArray(data.recipes)
        ? enrichBatchWithUniqueImages(data.recipes, 'chat')
        : [];

      const chefMsg: ChatMessage = {
        id: (Date.now() + 1).toString(),
        sender: 'chef',
        text: data.reply || "I've cooked up some recipe ideas for you!",
        timestamp: 'Just now',
        suggestedRecipes,
      };
      setChatMessages(prev => [...prev, chefMsg]);
    } catch (err: any) {
      const errorMsg: ChatMessage = {
        id: (Date.now() + 1).toString(),
        sender: 'chef',
        text: `⚠️ ${err.message || 'The AI assistant is temporarily unavailable. Please try again.'}`,
        timestamp: 'Just now'
      };
      setChatMessages(prev => [...prev, errorMsg]);
    } finally {
      setChatLoading(false);
    }
  };

  // Follow-up culinary question inside modal
  const handleAskAssistant = async (prefilled?: string) => {
    const q = prefilled || assistantQuestion.trim();
    if (!q || !activeRecipeModal || assistantLoading) return;

    setAssistantLoading(true);
    setAssistantAnswer(null);

    try {
      const res = await fetch('/api/assistant/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: q,
          recipeContext: `Recipe: ${activeRecipeModal.name}. Ingredients: ${activeRecipeModal.ingredientsList.map(i => i.item).join(', ')}`
        })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'The AI cooking assistant is currently unavailable.');
      }
      setAssistantAnswer(data.answer || 'Here is the culinary recommendation.');
    } catch (err: any) {
      setAssistantAnswer(`⚠️ ${err.message || 'Unable to reach ChefMate AI right now. Please try again.'}`);
    } finally {
      setAssistantLoading(false);
    }
  };

  // Generate more dishes like the opened recipe inside modal
  const handleLoadMoreDishesForRecipe = async (recipe: Recipe) => {
    if (modalRelatedLoading) return;
    setModalRelatedLoading(true);
    setModalRelatedError(null);
    try {
      const res = await fetch('/api/recipes/by-category', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: recipe.category,
          dietaryPreference: recipe.dietaryTags?.includes('Vegan')
            ? 'Vegan'
            : recipe.dietaryTags?.includes('Vegetarian')
            ? 'Vegetarian'
            : 'All',
          cuisine: recipe.cuisine || 'All'
        })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not generate more dishes right now.');
      }
      if (data.recipes && Array.isArray(data.recipes) && data.recipes.length > 0) {
        const filtered = (data.recipes as Recipe[]).filter(
          r => r.name.toLowerCase() !== recipe.name.toLowerCase()
        );
        setModalRelatedAiDishes(enrichBatchWithUniqueImages(filtered, 'rel'));
      } else {
        throw new Error('No additional dishes returned. Please try again.');
      }
    } catch (err: any) {
      setModalRelatedError(err.message || 'Unable to generate more dishes right now.');
    } finally {
      setModalRelatedLoading(false);
    }
  };

  // Open recipe details modal
  const openRecipeDetails = (recipe: Recipe) => {
    setActiveRecipeModal(recipe);
    setModalServingMultiplier(1);
    setCheckedIngredients({});
    setActiveModalImageIndex(0);
    setModalRelatedAiDishes([]);
    setModalRelatedError(null);
    setAssistantQuestion('');
    setAssistantAnswer(null);
    if (modalScrollRef.current) {
      modalScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const activeModalGallery = useMemo(() => {
    if (!activeRecipeModal) return [];
    return getRecipeGallery(activeRecipeModal);
  }, [activeRecipeModal]);

  const relatedDishesForModal = useMemo(() => {
    if (!activeRecipeModal) return [];
    const sameCuisine = POPULAR_RECIPES.filter(
      r =>
        r.id !== activeRecipeModal.id &&
        r.name.toLowerCase() !== activeRecipeModal.name.toLowerCase() &&
        activeRecipeModal.cuisine &&
        r.cuisine?.toLowerCase() === activeRecipeModal.cuisine.toLowerCase()
    );
    const sameCategory = POPULAR_RECIPES.filter(
      r =>
        r.id !== activeRecipeModal.id &&
        r.name.toLowerCase() !== activeRecipeModal.name.toLowerCase() &&
        r.category === activeRecipeModal.category &&
        !sameCuisine.some(s => s.id === r.id)
    );
    return [...sameCuisine, ...sameCategory].slice(0, 4);
  }, [activeRecipeModal]);

  // Scale ingredient quantities dynamically
  const scaleQuantity = (quantityStr: string, multiplier: number): string => {
    if (multiplier === 1) return quantityStr;
    const match = quantityStr.match(/^([\d./]+)\s*(.*)$/);
    if (!match) return `${quantityStr} (x${multiplier})`;
    const numPart = match[1];
    const unitPart = match[2];

    let num = parseFloat(numPart);
    if (numPart.includes('/')) {
      const [n, d] = numPart.split('/');
      num = parseFloat(n) / parseFloat(d);
    }

    if (isNaN(num)) return `${quantityStr} (x${multiplier})`;
    const scaled = num * multiplier;
    const rounded = Math.round(scaled * 10) / 10;
    return `${rounded} ${unitPart}`.trim();
  };

  // Filtered favourites
  const filteredFavourites = useMemo(() => {
    if (!favouriteFilter.trim()) return favourites;
    const term = favouriteFilter.toLowerCase();
    return favourites.filter(
      r =>
        r.name.toLowerCase().includes(term) ||
        r.category.toLowerCase().includes(term) ||
        r.ingredientsList.some(i => i.item.toLowerCase().includes(term))
    );
  }, [favourites, favouriteFilter]);

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#232724] font-['Plus_Jakarta_Sans',sans-serif] flex flex-col antialiased">
      
      {/* ─── NAVIGATION BAR ─── */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#E6E1D8] shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-18 flex items-center justify-between">
          
          {/* Logo */}
          <div 
            onClick={() => setActiveTab('home')}
            className="flex items-center gap-3 cursor-pointer group select-none"
          >
            <div className="w-10 h-10 rounded-xl bg-[#3E5F48] text-white flex items-center justify-center shadow-sm group-hover:bg-[#314B39] transition">
              <ChefHat className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-baseline gap-1">
                <span className="text-xl font-bold tracking-tight text-[#232724]">Chef<strong className="text-[#E76F51]">Mate</strong></span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-[#EBF2EC] text-[#3E5F48] font-semibold">AI Kitchen</span>
              </div>
              <p className="text-[10px] text-[#647067] hidden sm:block">Turn Your Ingredients into Delicious Meals</p>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="flex items-center gap-1 sm:gap-2">
            <button
              onClick={() => setActiveTab('home')}
              className={`px-3.5 py-2 rounded-xl text-sm font-medium transition ${
                activeTab === 'home'
                  ? 'bg-[#EBF2EC] text-[#3E5F48] font-semibold'
                  : 'text-[#647067] hover:text-[#232724] hover:bg-[#F5F2EA]'
              }`}
            >
              Home
            </button>
            <button
              onClick={() => setActiveTab('find')}
              className={`px-3.5 py-2 rounded-xl text-sm font-medium transition ${
                activeTab === 'find'
                  ? 'bg-[#EBF2EC] text-[#3E5F48] font-semibold'
                  : 'text-[#647067] hover:text-[#232724] hover:bg-[#F5F2EA]'
              }`}
            >
              Find Recipes
            </button>
            <button
              onClick={() => setActiveTab('categories')}
              className={`px-3.5 py-2 rounded-xl text-sm font-medium transition ${
                activeTab === 'categories'
                  ? 'bg-[#EBF2EC] text-[#3E5F48] font-semibold'
                  : 'text-[#647067] hover:text-[#232724] hover:bg-[#F5F2EA]'
              }`}
            >
              Categories
            </button>
            <button
              onClick={() => setActiveTab('chat')}
              className={`px-3.5 py-2 rounded-xl text-sm font-medium flex items-center gap-1.5 transition ${
                activeTab === 'chat'
                  ? 'bg-[#EBF2EC] text-[#3E5F48] font-semibold'
                  : 'text-[#647067] hover:text-[#232724] hover:bg-[#F5F2EA]'
              }`}
            >
              <Sparkles className="w-4 h-4 text-[#E76F51]" />
              AI Chef
            </button>
            <button
              onClick={() => setActiveTab('budget')}
              className={`px-3.5 py-2 rounded-xl text-sm font-medium transition ${
                activeTab === 'budget'
                  ? 'bg-[#EBF2EC] text-[#3E5F48] font-semibold'
                  : 'text-[#647067] hover:text-[#232724] hover:bg-[#F5F2EA]'
              }`}
            >
              Budget Meals
            </button>
            <button
              onClick={() => setActiveTab('favourites')}
              className={`px-3.5 py-2 rounded-xl text-sm font-medium flex items-center gap-1.5 transition ${
                activeTab === 'favourites'
                  ? 'bg-[#EBF2EC] text-[#3E5F48] font-semibold'
                  : 'text-[#647067] hover:text-[#232724] hover:bg-[#F5F2EA]'
              }`}
            >
              <Heart className={`w-4 h-4 ${favourites.length > 0 ? 'text-[#E76F51] fill-[#E76F51]' : 'text-[#647067]'}`} />
              <span className="hidden md:inline">Favourites</span>
              <span className="ml-1 text-xs px-2 py-0.5 rounded-full bg-[#E76F51] text-white font-bold">
                {favourites.length}
              </span>
            </button>
            <button
              onClick={() => setActiveTab('about')}
              className={`px-3.5 py-2 rounded-xl text-sm font-medium transition ${
                activeTab === 'about'
                  ? 'bg-[#EBF2EC] text-[#3E5F48] font-semibold'
                  : 'text-[#647067] hover:text-[#232724] hover:bg-[#F5F2EA]'
              }`}
            >
              About
            </button>
          </nav>
        </div>
      </header>

      {/* ─── MAIN CONTENT VIEWPORT ─── */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* ════════════════════════════════════════════════════
             SECTION 1: CLEAN PROFESSIONAL HOME PAGE
           ════════════════════════════════════════════════════ */}
        {activeTab === 'home' && (
          <div className="space-y-14">
            
            {/* Hero Section */}
            <section className="relative rounded-3xl bg-linear-to-b from-[#F2EFE9] to-[#FAF7F2] border border-[#E6E1D8] p-8 sm:p-14 text-center overflow-hidden shadow-xs">
              
              {/* Decorative Subtle Culinary Accents */}
              <div className="absolute top-4 left-6 text-6xl opacity-15 pointer-events-none select-none">🥑</div>
              <div className="absolute bottom-6 right-8 text-7xl opacity-15 pointer-events-none select-none">🍳</div>
              <div className="absolute top-8 right-14 text-5xl opacity-15 pointer-events-none select-none">🍝</div>

              <div className="max-w-3xl mx-auto space-y-6 relative z-10">
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#EBF2EC] text-[#3E5F48] text-xs sm:text-sm font-semibold border border-[#D5E3D8]">
                  <Sparkles className="w-4 h-4 text-[#E76F51]" />
                  <span>Smart Kitchen Assistant &bull; Turn What You Have into Great Food</span>
                </div>

                <h1 className="text-4xl sm:text-5xl lg:text-6xl font-serif text-[#232724] tracking-tight leading-[1.15]">
                  Turn Your Ingredients into <span className="text-[#E76F51] italic">Delicious Meals!</span>
                </h1>

                <p className="text-base sm:text-lg text-[#5A665E] max-w-2xl mx-auto leading-relaxed">
                  Don't know what to cook? Enter the ingredients in your kitchen to discover personalized recipes, foolproof step-by-step cooking instructions, preparation times, and smart cooking tips.
                </p>

                {/* Main Search Bar */}
                <div className="bg-white p-2 sm:p-2.5 rounded-2xl sm:rounded-full shadow-md border border-[#E6E1D8] flex flex-col sm:flex-row items-center gap-2 max-w-2xl mx-auto">
                  <div className="flex items-center gap-2.5 px-3 w-full flex-1">
                    <Search className="w-5 h-5 text-[#8C9890]" />
                    <input
                      type="text"
                      value={heroSearchText}
                      onChange={e => setHeroSearchText(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          launchFindFromHome(heroSearchText);
                        }
                      }}
                      placeholder="e.g. Rice, Tomato, Onion, Potato or Pasta..."
                      className="w-full text-sm sm:text-base text-[#232724] bg-transparent outline-none placeholder:text-[#8C9890]"
                    />
                  </div>
                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <button
                      onClick={() => launchFindFromHome(heroSearchText)}
                      className="flex-1 sm:flex-none px-6 py-3 rounded-full bg-[#3E5F48] hover:bg-[#314B39] text-white font-semibold text-sm transition shadow-sm flex items-center justify-center gap-1.5"
                    >
                      <Utensils className="w-4 h-4" />
                      Find Recipes
                    </button>
                    <button
                      onClick={() => setActiveTab('chat')}
                      className="px-5 py-3 rounded-full bg-[#E76F51] hover:bg-[#D65A3D] text-white font-semibold text-sm transition shadow-sm flex items-center justify-center gap-1.5"
                    >
                      <Sparkles className="w-4 h-4" />
                      Ask AI Chef
                    </button>
                  </div>
                </div>

                {/* Popular Pantry Shortcut Buttons */}
                <div className="flex flex-wrap items-center justify-center gap-2 pt-2 text-xs">
                  <span className="text-[#647067] font-semibold">Try Quick Combos:</span>
                  <button
                    onClick={() => launchFindFromHome('Rice, Tomato, Onion, Potato', 'Indian')}
                    className="px-3.5 py-1.5 rounded-full bg-white border border-[#E6E1D8] text-[#3E5F48] hover:border-[#3E5F48] hover:bg-[#EBF2EC] transition font-medium"
                  >
                    🇮🇳 Rice, Tomato, Onion, Potato
                  </button>
                  <button
                    onClick={() => launchFindFromHome('Pasta, Tomatoes, Garlic, Olive Oil', 'Italian')}
                    className="px-3.5 py-1.5 rounded-full bg-white border border-[#E6E1D8] text-[#3E5F48] hover:border-[#3E5F48] hover:bg-[#EBF2EC] transition font-medium"
                  >
                    🇮🇹 Pasta, Tomatoes, Garlic
                  </button>
                  <button
                    onClick={() => launchFindFromHome('Noodles, Soy Sauce, Ginger, Mushrooms', 'Japanese')}
                    className="px-3.5 py-1.5 rounded-full bg-white border border-[#E6E1D8] text-[#3E5F48] hover:border-[#3E5F48] hover:bg-[#EBF2EC] transition font-medium"
                  >
                    🇯🇵 Noodles, Soy Sauce, Ginger
                  </button>
                  <button
                    onClick={() => launchFindFromHome('Cucumber, Tomatoes, Olives, Feta', 'Greek')}
                    className="px-3.5 py-1.5 rounded-full bg-white border border-[#E6E1D8] text-[#3E5F48] hover:border-[#3E5F48] hover:bg-[#EBF2EC] transition font-medium"
                  >
                    🇬🇷 Cucumber, Olives, Feta
                  </button>
                  <button
                    onClick={() => launchFindFromHome('Rice, Eggs, Garlic, Soy Sauce', 'Indonesian')}
                    className="px-3.5 py-1.5 rounded-full bg-white border border-[#E6E1D8] text-[#3E5F48] hover:border-[#3E5F48] hover:bg-[#EBF2EC] transition font-medium"
                  >
                    🇮🇩 Rice, Eggs, Garlic
                  </button>
                </div>
              </div>
            </section>

            {/* ─── SECTION 2: HOW CHEFMATE WORKS ─── */}
            <section className="bg-white rounded-3xl p-8 sm:p-12 border border-[#E6E1D8] shadow-xs">
              <div className="text-center max-w-2xl mx-auto mb-10">
                <span className="text-xs font-bold text-[#E76F51] uppercase tracking-wider">Simple 3-Step Process</span>
                <h2 className="text-2xl sm:text-3xl font-serif font-bold text-[#232724] mt-1">How ChefMate Works</h2>
                <p className="text-sm text-[#647067] mt-2">Cooking great food with what you already have at home is as easy as 1-2-3.</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-8 relative">
                
                {/* Step 1 */}
                <div className="p-6 rounded-2xl bg-[#FAF7F2] border border-[#EAE5DC] flex flex-col items-start space-y-4 relative group hover:border-[#3E5F48] transition">
                  <div className="w-14 h-14 rounded-2xl bg-[#EBF2EC] text-[#3E5F48] flex items-center justify-center font-bold text-xl shadow-xs">
                    <ShoppingBag className="w-7 h-7" />
                  </div>
                  <div className="space-y-1.5">
                    <span className="text-xs font-bold text-[#E76F51] uppercase tracking-wide">Step 1</span>
                    <h3 className="font-bold text-xl text-[#232724]">Enter Ingredients</h3>
                    <p className="text-sm text-[#647067] leading-relaxed">
                      Users enter ingredients available in their kitchen. Type items separated by commas or tap our quick pantry staples.
                    </p>
                  </div>
                  <button
                    onClick={() => setActiveTab('find')}
                    className="mt-auto pt-2 text-xs font-bold text-[#3E5F48] hover:text-[#232724] inline-flex items-center gap-1 group-hover:translate-x-1 transition"
                  >
                    Try Adding Ingredients <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Step 2 */}
                <div className="p-6 rounded-2xl bg-[#FAF7F2] border border-[#EAE5DC] flex flex-col items-start space-y-4 relative group hover:border-[#3E5F48] transition">
                  <div className="w-14 h-14 rounded-2xl bg-[#FDF0EC] text-[#E76F51] flex items-center justify-center font-bold text-xl shadow-xs">
                    <Sparkles className="w-7 h-7" />
                  </div>
                  <div className="space-y-1.5">
                    <span className="text-xs font-bold text-[#E76F51] uppercase tracking-wide">Step 2</span>
                    <h3 className="font-bold text-xl text-[#232724]">AI Finds Recipes</h3>
                    <p className="text-sm text-[#647067] leading-relaxed">
                      AI analyses the ingredients and suggests suitable recipes, matching flavors and highlighting any small extra seasonings needed.
                    </p>
                  </div>
                  <button
                    onClick={() => launchFindFromHome(ingredientsText)}
                    className="mt-auto pt-2 text-xs font-bold text-[#E76F51] hover:text-[#C94B2E] inline-flex items-center gap-1 group-hover:translate-x-1 transition"
                  >
                    Discover Matched Recipes <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Step 3 */}
                <div className="p-6 rounded-2xl bg-[#FAF7F2] border border-[#EAE5DC] flex flex-col items-start space-y-4 relative group hover:border-[#3E5F48] transition">
                  <div className="w-14 h-14 rounded-2xl bg-[#EBF2EC] text-[#3E5F48] flex items-center justify-center font-bold text-xl shadow-xs">
                    <Flame className="w-7 h-7" />
                  </div>
                  <div className="space-y-1.5">
                    <span className="text-xs font-bold text-[#E76F51] uppercase tracking-wide">Step 3</span>
                    <h3 className="font-bold text-xl text-[#232724]">Start Cooking</h3>
                    <p className="text-sm text-[#647067] leading-relaxed">
                      Users select a recipe and view ingredients, quantities and step-by-step cooking instructions with tips and serving scaling.
                    </p>
                  </div>
                  <button
                    onClick={() => openRecipeDetails(POPULAR_RECIPES[0])}
                    className="mt-auto pt-2 text-xs font-bold text-[#3E5F48] hover:text-[#232724] inline-flex items-center gap-1 group-hover:translate-x-1 transition"
                  >
                    Preview Recipe Guide <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

              </div>
            </section>

            {/* Popular & Cuisine Recommendations Section */}
            <section className="space-y-6">
              <div className="flex flex-col sm:flex-row items-start sm:items-end justify-between gap-4">
                <div>
                  <span className="text-xs font-bold text-[#E76F51] uppercase tracking-wider">Chef's Recommendations</span>
                  <h2 className="text-2xl sm:text-3xl font-serif font-bold text-[#232724]">Global Cuisines & Everyday Dishes</h2>
                  <p className="text-sm text-[#647067] mt-1">
                    Explore Indian, Italian, Greek, Peruvian, Portuguese, Spanish, Japanese, Turkish, Chinese, French & Indonesian classics
                  </p>
                </div>
                <button
                  onClick={() => setActiveTab('categories')}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#3E5F48] hover:text-[#232724] transition"
                >
                  Browse All Categories <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              {/* Cuisine & Dietary Quick Filter Bar */}
              <div className="bg-white rounded-2xl p-4 border border-[#E6E1D8] shadow-2xs space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-[#647067] uppercase mr-1">Cuisine:</span>
                  <button
                    onClick={() => setHomeCuisine('All')}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition border ${
                      homeCuisine === 'All'
                        ? 'bg-[#3E5F48] text-white border-[#3E5F48]'
                        : 'bg-[#FAF7F2] text-[#5A665E] border-[#E6E1D8] hover:border-[#3E5F48]'
                    }`}
                  >
                    All Cuisines
                  </button>
                  {CUISINE_OPTIONS.map(c => (
                    <button
                      key={c.value}
                      onClick={() => setHomeCuisine(c.value)}
                      title={c.description}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition border ${
                        homeCuisine === c.value
                          ? 'bg-[#3E5F48] text-white border-[#3E5F48]'
                          : 'bg-[#FAF7F2] text-[#5A665E] border-[#E6E1D8] hover:border-[#3E5F48]'
                      }`}
                    >
                      {c.flag} {c.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[#F0ECE4]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-[#647067] uppercase mr-1">Diet:</span>
                    {(['All', 'Vegan', 'Vegetarian', 'Eggetarian', 'Non-vegetarian'] as DietaryPreference[]).map(diet => (
                      <button
                        key={diet}
                        onClick={() => setHomeDietary(diet)}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold transition border ${
                          homeDietary === diet
                            ? 'bg-[#E76F51] text-white border-[#E76F51]'
                            : 'bg-[#FAF7F2] text-[#5A665E] border-[#E6E1D8] hover:border-[#E76F51]'
                        }`}
                      >
                        {diet === 'All' ? 'All Diets' : diet}
                      </button>
                    ))}
                  </div>

                  {homeCuisine !== 'All' && (() => {
                    const activeOpt = CUISINE_OPTIONS.find(c => c.value === homeCuisine);
                    if (!activeOpt) return null;
                    return (
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#3E5F48] bg-[#EBF2EC] px-3 py-1.5 rounded-xl">
                        <span>
                          <strong>{activeOpt.flag} {activeOpt.label}:</strong> {activeOpt.description}
                        </span>
                        <button
                          onClick={() => {
                            setCategoryCuisine(homeCuisine);
                            setCategoryDietary(homeDietary);
                            setActiveTab('categories');
                          }}
                          className="font-bold underline hover:text-[#232724] whitespace-nowrap"
                        >
                          Explore in Categories &rarr;
                        </button>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {filteredHomeRecipes.length === 0 ? (
                <div className="bg-white rounded-3xl p-8 border border-[#E6E1D8] text-center space-y-3">
                  <p className="text-sm text-[#5A665E]">
                    Looking for <strong>{homeDietary}</strong> dishes in <strong>{homeCuisine}</strong> cuisine? Generate fresh custom recipes with ChefMate AI!
                  </p>
                  <button
                    onClick={() => {
                      setCategoryCuisine(homeCuisine);
                      setCategoryDietary(homeDietary);
                      setActiveTab('categories');
                    }}
                    className="px-5 py-2.5 rounded-full bg-[#3E5F48] hover:bg-[#314B39] text-white text-xs font-bold transition inline-flex items-center gap-1.5"
                  >
                    <Sparkles className="w-4 h-4" />
                    Generate {homeDietary} {homeCuisine} Recipes
                  </button>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {visibleHomeRecipes.map(recipe => (
                      <RecipeCard
                        key={recipe.id}
                        recipe={recipe}
                        isFav={isFavourite(recipe.id)}
                        onToggleFav={e => toggleFavourite(recipe, e)}
                        onOpen={() => openRecipeDetails(recipe)}
                      />
                    ))}
                  </div>

                  {homeCuisine === 'All' && filteredHomeRecipes.length > 12 && (
                    <div className="flex justify-center">
                      <button
                        onClick={() => setShowAllHome(prev => !prev)}
                        className="px-6 py-2.5 rounded-full bg-white border border-[#E6E1D8] hover:border-[#3E5F48] text-[#3E5F48] text-sm font-semibold shadow-2xs transition inline-flex items-center gap-2"
                      >
                        {showAllHome
                          ? 'Show Fewer Recipes'
                          : `Show All ${filteredHomeRecipes.length} Global Recipes`}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>

          </div>
        )}

        {/* ════════════════════════════════════════════════════
             SECTION 2: FULLY FUNCTIONAL "FIND RECIPES"
           ════════════════════════════════════════════════════ */}
        {activeTab === 'find' && (
          <div className="space-y-8 max-w-5xl mx-auto">
            
            <div className="text-center max-w-2xl mx-auto space-y-2">
              <span className="text-xs font-bold text-[#E76F51] uppercase tracking-wider">Smart Ingredient Matching</span>
              <h2 className="text-3xl font-serif font-bold text-[#232724]">Find Recipes by Your Ingredients</h2>
              <p className="text-sm text-[#647067]">
                Enter multiple ingredients separated by commas (e.g. <strong>Rice, Tomato, Onion, Potato</strong>). ChefMate will find and generate multiple tailored recipes!
              </p>
            </div>

            {/* Ingredient Input Panel */}
            <div className="bg-white rounded-3xl p-6 sm:p-8 border border-[#E6E1D8] shadow-xs space-y-6">
              
              {/* Comma-separated input box */}
              <div>
                <label className="block text-xs font-bold text-[#647067] uppercase mb-2">
                  Enter Ingredients (separated by commas)
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="flex-1 relative">
                    <input
                      type="text"
                      value={ingredientsText}
                      onChange={e => {
                        setIngredientsText(e.target.value);
                        setIngredients(parseIngredientsText(e.target.value));
                        if (finderValidationMsg) setFinderValidationMsg(null);
                      }}
                      onKeyDown={e => {
                        if (e.key === 'Enter') handleFindRecipes();
                      }}
                      placeholder="e.g. Rice, Tomato, Onion, Potato..."
                      className="w-full bg-[#FAF7F2] border border-[#E6E1D8] rounded-xl px-4 py-3 text-sm sm:text-base text-[#232724] outline-none focus:border-[#3E5F48] focus:bg-white transition"
                    />
                  </div>
                  <button
                    onClick={() => handleFindRecipes()}
                    disabled={finderLoading}
                    className="px-8 py-3 rounded-xl bg-[#3E5F48] hover:bg-[#314B39] disabled:opacity-50 text-white font-bold text-sm sm:text-base transition shadow-sm flex items-center justify-center gap-2"
                  >
                    {finderLoading ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Finding Recipes...</span>
                      </>
                    ) : (
                      <>
                        <Utensils className="w-4 h-4" />
                        <span>Find Recipes</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Validation Message if empty */}
              {finderValidationMsg && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>{finderValidationMsg}</span>
                </div>
              )}

              {/* Active Ingredient Chips */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-[#647067] uppercase">
                    Detected Ingredients ({ingredients.length}):
                  </span>
                  {ingredients.length > 0 && (
                    <button
                      onClick={() => {
                        setIngredientsText('');
                        setIngredients([]);
                      }}
                      className="text-xs text-[#E76F51] hover:underline font-medium"
                    >
                      Clear All
                    </button>
                  )}
                </div>

                <div className="min-h-12 p-3 bg-[#FAF7F2] rounded-2xl border border-dashed border-[#D5CEC2] flex flex-wrap gap-2 items-center">
                  {ingredients.length === 0 ? (
                    <span className="text-xs text-[#8C9890] italic">
                      No ingredients entered yet. Type above (e.g. Rice, Tomato, Onion, Potato) or click common staples below.
                    </span>
                  ) : (
                    ingredients.map(item => (
                      <span
                        key={item}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#EBF2EC] text-[#3E5F48] font-semibold text-xs border border-[#CCE0D1] shadow-2xs"
                      >
                        {item}
                        <button
                          onClick={() => removeIngredientChip(item)}
                          className="hover:text-red-600 transition"
                          title="Remove"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    ))
                  )}
                </div>
              </div>

              {/* Quick Add Common Staples */}
              <div>
                <span className="text-xs font-bold text-[#647067] uppercase block mb-2">Click to Add Quick Staples:</span>
                <div className="flex flex-wrap gap-2">
                  {COMMON_INGREDIENTS.map(staple => {
                    const isAdded = ingredients.some(i => i.toLowerCase() === staple.toLowerCase());
                    return (
                      <button
                        key={staple}
                        type="button"
                        onClick={() => (isAdded ? removeIngredientChip(staple) : addIngredientChip(staple))}
                        className={`text-xs px-3 py-1.5 rounded-full font-medium transition border ${
                          isAdded
                            ? 'bg-[#3E5F48] text-white border-[#3E5F48]'
                            : 'bg-white text-[#5A665E] border-[#E6E1D8] hover:border-[#3E5F48] hover:text-[#3E5F48]'
                        }`}
                      >
                        {isAdded ? `✓ ${staple}` : `+ ${staple}`}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Dietary, Cuisine & Serving Preferences */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-[#EAE5DC]">
                <div>
                  <label className="block text-xs font-bold text-[#647067] uppercase mb-1.5">Dietary Preference</label>
                  <select
                    value={finderDietary}
                    onChange={e => setFinderDietary(e.target.value as DietaryPreference)}
                    className="w-full bg-[#FAF7F2] border border-[#E6E1D8] rounded-xl px-3 py-2 text-sm text-[#232724] outline-none focus:border-[#3E5F48]"
                  >
                    <option value="All">All Diets</option>
                    <option value="Vegetarian">Vegetarian</option>
                    <option value="Vegan">Vegan</option>
                    <option value="Eggetarian">Eggetarian</option>
                    <option value="Non-vegetarian">Non-vegetarian</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#647067] uppercase mb-1.5">Cuisine Style</label>
                  <select
                    value={finderCuisine}
                    onChange={e => setFinderCuisine(e.target.value as CuisinePreference)}
                    className="w-full bg-[#FAF7F2] border border-[#E6E1D8] rounded-xl px-3 py-2 text-sm text-[#232724] outline-none focus:border-[#3E5F48]"
                  >
                    <option value="All">All Cuisines</option>
                    {CUISINE_OPTIONS.map(c => (
                      <option key={c.value} value={c.value}>
                        {c.flag} {c.label} Cuisine
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#647067] uppercase mb-1.5">Allergies / Dislikes</label>
                  <input
                    type="text"
                    value={finderAllergies}
                    onChange={e => setFinderAllergies(e.target.value)}
                    placeholder="e.g. Peanuts, Gluten, Dairy"
                    className="w-full bg-[#FAF7F2] border border-[#E6E1D8] rounded-xl px-3 py-2 text-sm text-[#232724] outline-none focus:border-[#3E5F48]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#647067] uppercase mb-1.5">Number of Servings</label>
                  <select
                    value={finderServings}
                    onChange={e => setFinderServings(parseInt(e.target.value, 10))}
                    className="w-full bg-[#FAF7F2] border border-[#E6E1D8] rounded-xl px-3 py-2 text-sm text-[#232724] outline-none focus:border-[#3E5F48]"
                  >
                    <option value={1}>1 Person</option>
                    <option value={2}>2 People</option>
                    <option value={4}>4 People</option>
                    <option value={6}>6 People</option>
                  </select>
                </div>
              </div>

            </div>

            {/* Loading Indicator Animation */}
            {finderLoading && finderResults.length === 0 && (
              <div className="bg-white rounded-3xl p-10 border border-[#E6E1D8] text-center space-y-4 shadow-xs">
                <div className="relative w-16 h-16 mx-auto flex items-center justify-center">
                  <div className="w-16 h-16 rounded-full border-4 border-[#EBF2EC] border-t-[#3E5F48] animate-spin"></div>
                  <ChefHat className="w-8 h-8 text-[#E76F51] absolute" />
                </div>
                <div>
                  <h3 className="font-bold text-lg text-[#232724]">Finding All Matching Recipes...</h3>
                  <p className="text-xs text-[#647067] mt-1">Analyzing ingredients: {ingredients.join(', ')}</p>
                </div>
              </div>
            )}

            {/* Error or Partial-Load Notice Banner */}
            {finderError && (
              <div className={`p-4 sm:p-5 rounded-2xl border text-sm space-y-2.5 ${
                finderResults.length > 0
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}>
                <div className="flex items-center gap-2.5 font-bold">
                  <AlertCircle className={`w-5 h-5 shrink-0 ${finderResults.length > 0 ? 'text-amber-600' : 'text-red-600'}`} />
                  <span>{finderResults.length > 0 ? 'Curated Matches Loaded' : 'AI Recipe Service Notice'}</span>
                </div>
                <p className={`text-xs leading-relaxed ${finderResults.length > 0 ? 'text-amber-800' : 'text-red-700'}`}>
                  {finderError}
                </p>
                <button
                  onClick={() => handleFindRecipes()}
                  className={`px-4 py-2 rounded-xl text-white text-xs font-bold transition inline-flex items-center gap-1.5 ${
                    finderResults.length > 0 ? 'bg-amber-600 hover:bg-amber-700' : 'bg-red-600 hover:bg-red-700'
                  }`}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {finderResults.length > 0 ? 'Retry Loading Additional AI Recipes' : 'Retry Recipe Search'}
                </button>
              </div>
            )}

            {/* Generated & Curated Matching Recipe Cards */}
            {finderResults.length > 0 && (
              <div className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-2xl font-serif font-bold text-[#232724]">All Matching Recipes</h3>
                    <p className="text-xs text-[#647067]">
                      Showing recipes for: <strong>{ingredients.join(', ')}</strong>
                      {finderLoading && ' • Generating even more AI dishes...'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold px-3 py-1.5 rounded-full bg-[#EBF2EC] text-[#3E5F48]">
                      {finderResults.length} Recipes Found
                    </span>
                    <button
                      onClick={handleGenerateMoreFinderRecipes}
                      disabled={finderLoading || finderLoadingMore}
                      className="px-4 py-1.5 rounded-full bg-[#3E5F48] hover:bg-[#314B39] disabled:opacity-50 text-white text-xs font-bold transition inline-flex items-center gap-1.5"
                    >
                      {finderLoadingMore || finderLoading ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 text-[#F6B7A7]" />
                      )}
                      <span>{finderLoadingMore ? 'Generating More...' : 'Generate More Recipes'}</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {finderResults.map(recipe => (
                    <RecipeCard
                      key={recipe.id}
                      recipe={recipe}
                      isFav={isFavourite(recipe.id)}
                      onToggleFav={e => toggleFavourite(recipe, e)}
                      onOpen={() => openRecipeDetails(recipe)}
                      showIngredientBreakdown
                    />
                  ))}
                </div>
              </div>
            )}

          </div>
        )}

        {/* ════════════════════════════════════════════════════
             SECTION 3: CATEGORIES
           ════════════════════════════════════════════════════ */}
        {activeTab === 'categories' && (
          <div className="space-y-8 max-w-6xl mx-auto">
            
            <div className="text-center max-w-2xl mx-auto space-y-2">
              <span className="text-xs font-bold text-[#E76F51] uppercase tracking-wider">Browse by Course</span>
              <h2 className="text-3xl font-serif font-bold text-[#232724]">Explore Culinary Categories</h2>
              <p className="text-sm text-[#647067]">Select a meal category to discover breakfast ideas, hearty dinners, snacks, and sweet treats.</p>
            </div>

            {/* Category Navigation Pills */}
            <div className="flex items-center justify-center gap-2 sm:gap-3 flex-wrap">
              {(['Breakfast', 'Lunch', 'Dinner', 'Snacks', 'Desserts', 'Healthy Meals'] as RecipeCategory[]).map(cat => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-5 py-2.5 rounded-full text-sm font-semibold transition border ${
                    selectedCategory === cat
                      ? 'bg-[#3E5F48] text-white border-[#3E5F48] shadow-xs'
                      : 'bg-white text-[#5A665E] border-[#E6E1D8] hover:border-[#3E5F48] hover:text-[#3E5F48]'
                  }`}
                >
                  {cat === 'Breakfast' && '🌅 '}
                  {cat === 'Lunch' && '☀️ '}
                  {cat === 'Dinner' && '🌙 '}
                  {cat === 'Snacks' && '🍿 '}
                  {cat === 'Desserts' && '🍰 '}
                  {cat === 'Healthy Meals' && '🥗 '}
                  {cat}
                </button>
              ))}
            </div>

            {/* Cuisine & Dietary Filters for Categories */}
            <div className="bg-white rounded-2xl p-4 border border-[#E6E1D8] shadow-2xs space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-[#647067] uppercase mr-1">Cuisine:</span>
                <button
                  onClick={() => setCategoryCuisine('All')}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition border ${
                    categoryCuisine === 'All'
                      ? 'bg-[#3E5F48] text-white border-[#3E5F48]'
                      : 'bg-[#FAF7F2] text-[#5A665E] border-[#E6E1D8] hover:border-[#3E5F48]'
                  }`}
                >
                  All Cuisines
                </button>
                {CUISINE_OPTIONS.map(c => (
                  <button
                    key={c.value}
                    onClick={() => setCategoryCuisine(c.value)}
                    title={c.description}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition border ${
                      categoryCuisine === c.value
                        ? 'bg-[#3E5F48] text-white border-[#3E5F48]'
                        : 'bg-[#FAF7F2] text-[#5A665E] border-[#E6E1D8] hover:border-[#3E5F48]'
                    }`}
                  >
                    {c.flag} {c.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-2.5 border-t border-[#F0ECE4]">
                <span className="text-xs font-bold text-[#647067] uppercase mr-1">Diet:</span>
                {(['All', 'Vegan', 'Vegetarian', 'Eggetarian', 'Non-vegetarian'] as DietaryPreference[]).map(diet => (
                  <button
                    key={diet}
                    onClick={() => setCategoryDietary(diet)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold transition border ${
                      categoryDietary === diet
                        ? 'bg-[#E76F51] text-white border-[#E76F51]'
                        : 'bg-[#FAF7F2] text-[#5A665E] border-[#E6E1D8] hover:border-[#E76F51]'
                    }`}
                  >
                    {diet === 'All' ? 'All Diets' : diet}
                  </button>
                ))}
              </div>
            </div>

            {/* Action Bar */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-white p-4 sm:p-5 rounded-2xl border border-[#E6E1D8] shadow-xs">
              <div>
                <h3 className="font-bold text-[#232724] text-base">
                  {categoryCuisine !== 'All' ? `${categoryCuisine} ` : ''}
                  {categoryDietary !== 'All' ? `${categoryDietary} ` : ''}
                  {selectedCategory} Recipes
                </h3>
                <p className="text-xs text-[#647067]">
                  {categoryCuisine !== 'All'
                    ? CUISINE_OPTIONS.find(c => c.value === categoryCuisine)?.description || 'Selected dishes with distinct flavors & step-by-step guides'
                    : 'Selected dishes across global cuisines with distinct flavors & step-by-step guides'}
                </p>
              </div>
              <button
                onClick={handleGenerateCategoryFromAI}
                disabled={categoryLoading}
                className="px-4 py-2 rounded-xl bg-[#EBF2EC] text-[#3E5F48] hover:bg-[#D7E6DA] font-semibold text-xs sm:text-sm transition flex items-center gap-1.5"
              >
                {categoryLoading ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4 text-[#E76F51]" />
                )}
                <span>Generate More AI {selectedCategory} Dishes</span>
              </button>
            </div>

            {/* Category Error Banner */}
            {categoryError && (
              <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>{categoryError}</span>
                </div>
                <button
                  onClick={handleGenerateCategoryFromAI}
                  className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold transition"
                >
                  Retry
                </button>
              </div>
            )}

            {/* Category Loading Indicator */}
            {categoryLoading && (
              <div className="bg-white rounded-3xl p-10 border border-[#E6E1D8] text-center space-y-3 shadow-xs">
                <RefreshCw className="w-8 h-8 text-[#3E5F48] animate-spin mx-auto" />
                <p className="text-sm font-semibold text-[#232724]">
                  Cooking up {categoryDietary !== 'All' ? `${categoryDietary} ` : ''}{categoryCuisine !== 'All' ? `${categoryCuisine} ` : ''}{selectedCategory} recipes...
                </p>
              </div>
            )}

            {/* Category Recipes Grid */}
            {!categoryLoading && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {categoryRecipes.map(recipe => (
                  <RecipeCard
                    key={recipe.id}
                    recipe={recipe}
                    isFav={isFavourite(recipe.id)}
                    onToggleFav={e => toggleFavourite(recipe, e)}
                    onOpen={() => openRecipeDetails(recipe)}
                  />
                ))}
              </div>
            )}

          </div>
        )}

        {/* ════════════════════════════════════════════════════
             SECTION 4: AI RECIPE CHATBOT
           ════════════════════════════════════════════════════ */}
        {activeTab === 'chat' && (
          <div className="max-w-4xl mx-auto space-y-4">
            
            {/* Chatbot Header */}
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#E6E1D8] shadow-xs flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-[#EBF2EC] text-[#3E5F48] flex items-center justify-center text-2xl shadow-xs">
                  👨‍🍳
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-bold text-[#232724]">ChefMate Cooking Assistant</h2>
                    <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span> Online
                    </span>
                  </div>
                  <p className="text-xs text-[#647067]">Ask recipe questions, kitchen substitutions, or food ideas</p>
                </div>
              </div>

              {/* Dietary & Cuisine Filter inside Chat */}
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-[#647067]">Cuisine:</span>
                  <select
                    value={chatCuisine}
                    onChange={e => setChatCuisine(e.target.value as CuisinePreference)}
                    className="text-xs font-semibold bg-[#FAF7F2] border border-[#E6E1D8] rounded-lg px-2.5 py-1.5 outline-none focus:border-[#3E5F48]"
                  >
                    <option value="All">Any Cuisine</option>
                    {CUISINE_OPTIONS.map(c => (
                      <option key={c.value} value={c.value}>
                        {c.flag} {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-[#647067]">Diet:</span>
                  <select
                    value={chatDietary}
                    onChange={e => setChatDietary(e.target.value as DietaryPreference)}
                    className="text-xs font-semibold bg-[#FAF7F2] border border-[#E6E1D8] rounded-lg px-2.5 py-1.5 outline-none focus:border-[#3E5F48]"
                  >
                    <option value="All">Any Diet</option>
                    <option value="Vegetarian">Vegetarian</option>
                    <option value="Vegan">Vegan</option>
                    <option value="Eggetarian">Eggetarian</option>
                    <option value="Non-vegetarian">Non-vegetarian</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Chat Messages Body */}
            <div className="bg-white rounded-3xl border border-[#E6E1D8] shadow-xs overflow-hidden flex flex-col h-[580px]">
              <div className="flex-1 p-4 sm:p-6 overflow-y-auto space-y-4 bg-[#FAF9F6]">
                {chatMessages.map(msg => (
                  <div
                    key={msg.id}
                    className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] sm:max-w-[75%] rounded-2xl p-4 text-sm leading-relaxed ${
                        msg.sender === 'user'
                          ? 'bg-[#3E5F48] text-white rounded-br-xs shadow-xs'
                          : 'bg-white text-[#232724] border border-[#E6E1D8] rounded-bl-xs shadow-xs'
                      }`}
                    >
                      <div className="whitespace-pre-line space-y-2">
                        {msg.text.split('\n\n').map((paragraph, idx) => (
                          <p key={idx}>{formatRichText(paragraph)}</p>
                        ))}
                      </div>

                      {/* Embedded Recipe Cards inside Chat when AI recommends recipes */}
                      {msg.suggestedRecipes && msg.suggestedRecipes.length > 0 && (
                        <div className="mt-4 space-y-3">
                          {msg.suggestedRecipes.map(rec => (
                            <div
                              key={rec.id}
                              onClick={() => openRecipeDetails(rec)}
                              className="bg-[#FAF7F2] rounded-2xl border border-[#E6E1D8] overflow-hidden flex flex-col sm:flex-row hover:border-[#3E5F48] transition cursor-pointer group"
                            >
                              <div className="w-full sm:w-36 h-36 sm:h-auto shrink-0 bg-[#EFECE6] relative">
                                <img
                                  src={rec.imageUrl}
                                  alt={rec.name}
                                  onError={e => {
                                    e.currentTarget.src = FALLBACK_FOOD_SVG;
                                  }}
                                  className="w-full h-full object-cover"
                                />
                                <button
                                  onClick={e => toggleFavourite(rec, e)}
                                  className="absolute top-2 right-2 w-7 h-7 rounded-full bg-white/90 shadow-xs flex items-center justify-center"
                                  title="Save to Favourites"
                                >
                                  <Heart
                                    className={`w-3.5 h-3.5 ${
                                      isFavourite(rec.id) ? 'text-[#E76F51] fill-[#E76F51]' : 'text-[#8C9890]'
                                    }`}
                                  />
                                </button>
                              </div>
                              <div className="p-3.5 flex-1 flex flex-col justify-between space-y-2">
                                <div>
                                  <div className="flex items-center gap-1.5 mb-1">
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EBF2EC] text-[#3E5F48]">
                                      {rec.category}
                                    </span>
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FDF0EC] text-[#E76F51]">
                                      {rec.difficulty}
                                    </span>
                                  </div>
                                  <h4 className="font-serif font-bold text-base text-[#232724] group-hover:text-[#3E5F48]">
                                    {rec.name}
                                  </h4>
                                  <p className="text-xs text-[#647067] line-clamp-2 mt-0.5">{rec.tagline}</p>
                                </div>
                                <div className="flex items-center justify-between pt-2 border-t border-[#EAE5DC] text-xs">
                                  <span className="text-[#647067] font-medium">
                                    ⏱️ {rec.totalTime || rec.cookTime} &bull; 👥 {rec.servings} serv
                                  </span>
                                  <span className="px-3 py-1 rounded-full bg-[#3E5F48] text-white font-semibold text-[11px]">
                                    View Recipe
                                  </span>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Quick starter chips inside welcome message */}
                      {msg.quickActions && msg.quickActions.length > 0 && (
                        <div className="mt-4 pt-3 border-t border-[#EAE5DC] flex flex-wrap gap-2">
                          <span className="text-xs font-semibold text-[#8C9890] w-full">Try asking:</span>
                          {msg.quickActions.map((action, i) => (
                            <button
                              key={i}
                              onClick={() => handleSendChatMessage(action)}
                              className="text-xs px-3 py-1.5 rounded-full bg-[#FAF7F2] text-[#3E5F48] border border-[#D5E3D8] hover:bg-[#EBF2EC] hover:border-[#3E5F48] transition text-left"
                            >
                              ✨ {action}
                            </button>
                          ))}
                        </div>
                      )}

                      <span className={`block text-[10px] mt-2 ${msg.sender === 'user' ? 'text-white/70 text-right' : 'text-[#8C9890]'}`}>
                        {msg.timestamp}
                      </span>
                    </div>
                  </div>
                ))}

                {chatLoading && (
                  <div className="flex justify-start">
                    <div className="bg-white border border-[#E6E1D8] rounded-2xl rounded-bl-xs p-4 shadow-xs flex items-center gap-2 text-sm text-[#647067]">
                      <RefreshCw className="w-4 h-4 animate-spin text-[#3E5F48]" />
                      <span>ChefMate is cooking up your recipe advice...</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Quick Prompts Bar */}
              <div className="px-4 py-2 bg-white border-t border-[#EAE5DC] flex items-center gap-2 overflow-x-auto no-scrollbar">
                <span className="text-[11px] font-bold text-[#8C9890] shrink-0">Suggestions:</span>
                <button
                  onClick={() => handleSendChatMessage('Give me a vegan Indian dinner recipe')}
                  className="text-xs px-3 py-1 rounded-full bg-[#FAF7F2] border border-[#E6E1D8] text-[#556359] hover:text-[#3E5F48] hover:border-[#3E5F48] transition shrink-0"
                >
                  🇮🇳 Vegan Indian Dinner
                </button>
                <button
                  onClick={() => handleSendChatMessage('Suggest an authentic Italian pasta recipe')}
                  className="text-xs px-3 py-1 rounded-full bg-[#FAF7F2] border border-[#E6E1D8] text-[#556359] hover:text-[#3E5F48] hover:border-[#3E5F48] transition shrink-0"
                >
                  🇮🇹 Italian Pasta
                </button>
                <button
                  onClick={() => handleSendChatMessage('Give me an easy Japanese ramen recipe')}
                  className="text-xs px-3 py-1 rounded-full bg-[#FAF7F2] border border-[#E6E1D8] text-[#556359] hover:text-[#3E5F48] hover:border-[#3E5F48] transition shrink-0"
                >
                  🇯🇵 Japanese Ramen
                </button>
                <button
                  onClick={() => handleSendChatMessage('Suggest a traditional Spanish tapas or paella dish')}
                  className="text-xs px-3 py-1 rounded-full bg-[#FAF7F2] border border-[#E6E1D8] text-[#556359] hover:text-[#3E5F48] hover:border-[#3E5F48] transition shrink-0"
                >
                  🇪🇸 Spanish Paella
                </button>
                <button
                  onClick={() => handleSendChatMessage('Give me a fresh Greek dinner recipe')}
                  className="text-xs px-3 py-1 rounded-full bg-[#FAF7F2] border border-[#E6E1D8] text-[#556359] hover:text-[#3E5F48] hover:border-[#3E5F48] transition shrink-0"
                >
                  🇬🇷 Greek Dinner
                </button>
                <button
                  onClick={() => handleSendChatMessage('How do I make Indonesian Nasi Goreng?')}
                  className="text-xs px-3 py-1 rounded-full bg-[#FAF7F2] border border-[#E6E1D8] text-[#556359] hover:text-[#3E5F48] hover:border-[#3E5F48] transition shrink-0"
                >
                  🇮🇩 Nasi Goreng
                </button>
                <button
                  onClick={() => handleSendChatMessage('What can I cook with potatoes and onions?')}
                  className="text-xs px-3 py-1 rounded-full bg-[#FAF7F2] border border-[#E6E1D8] text-[#556359] hover:text-[#3E5F48] hover:border-[#3E5F48] transition shrink-0"
                >
                  🥔 Potatoes & Onions
                </button>
                <button
                  onClick={() => handleSendChatMessage('Suggest a healthy breakfast')}
                  className="text-xs px-3 py-1 rounded-full bg-[#FAF7F2] border border-[#E6E1D8] text-[#556359] hover:text-[#3E5F48] hover:border-[#3E5F48] transition shrink-0"
                >
                  🥑 Healthy Breakfast
                </button>
              </div>

              {/* Chat Input Area */}
              <div className="p-3 sm:p-4 bg-white border-t border-[#E6E1D8] flex items-center gap-2">
                <input
                  type="text"
                  value={chatInput}
                  onChange={e => setChatInput(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') handleSendChatMessage();
                  }}
                  placeholder="Ask ChefMate: 'Can I replace butter with oil?' or 'Dinner with potatoes'..."
                  disabled={chatLoading}
                  className="flex-1 bg-[#FAF7F2] border border-[#E6E1D8] rounded-xl px-4 py-2.5 text-sm text-[#232724] outline-none focus:border-[#3E5F48] focus:bg-white transition"
                />
                <button
                  onClick={() => handleSendChatMessage()}
                  disabled={!chatInput.trim() || chatLoading}
                  className="px-5 py-2.5 rounded-xl bg-[#3E5F48] hover:bg-[#314B39] disabled:opacity-50 text-white font-semibold text-sm transition flex items-center gap-1.5 shadow-xs"
                >
                  <span>Send</span>
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </div>

          </div>
        )}

        {/* ════════════════════════════════════════════════════
             SECTION 5: BUDGET-BASED RECIPES
           ════════════════════════════════════════════════════ */}
        {activeTab === 'budget' && (
          <div className="space-y-8 max-w-5xl mx-auto">
            
            <div className="text-center max-w-2xl mx-auto space-y-2">
              <span className="text-xs font-bold text-[#E76F51] uppercase tracking-wider">Economical Meal Planning</span>
              <h2 className="text-3xl font-serif font-bold text-[#232724]">Budget-Friendly Recipes</h2>
              <p className="text-sm text-[#647067]">Cook hearty, satisfying meals that maximize taste while minimizing grocery spending.</p>
            </div>

            {/* Budget Configuration Card */}
            <div className="bg-white rounded-3xl p-6 sm:p-8 border border-[#E6E1D8] shadow-xs space-y-6">
              <div>
                <label className="block text-xs font-bold text-[#647067] uppercase mb-2">Select Budget Target</label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    { label: 'Super Saver (< $3 / ~₹90)', desc: 'Lentils, rice, eggs & root veg' },
                    { label: 'Everyday (< $5 / ~₹150)', desc: 'Pasta, curries, wholesome bowls' },
                    { label: 'Family Meal (< $10 / ~₹300)', desc: 'Generous one-pot family meals' }
                  ].map(b => (
                    <button
                      key={b.label}
                      onClick={() => setBudgetTier(b.label)}
                      className={`p-4 rounded-2xl border text-left transition ${
                        budgetTier === b.label
                          ? 'border-[#3E5F48] bg-[#EBF2EC]'
                          : 'border-[#E6E1D8] bg-[#FAF7F2] hover:border-[#3E5F48]'
                      }`}
                    >
                      <div className="font-bold text-sm text-[#232724]">{b.label}</div>
                      <div className="text-xs text-[#647067] mt-0.5">{b.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#647067] uppercase mb-1.5">Dietary Preference</label>
                  <select
                    value={budgetDietary}
                    onChange={e => setBudgetDietary(e.target.value as DietaryPreference)}
                    className="w-full bg-[#FAF7F2] border border-[#E6E1D8] rounded-xl px-3 py-2 text-sm text-[#232724] outline-none focus:border-[#3E5F48]"
                  >
                    <option value="All">All Diets</option>
                    <option value="Vegetarian">Vegetarian</option>
                    <option value="Vegan">Vegan</option>
                    <option value="Eggetarian">Eggetarian</option>
                    <option value="Non-vegetarian">Non-vegetarian</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#647067] uppercase mb-1.5">Cuisine Style</label>
                  <select
                    value={budgetCuisine}
                    onChange={e => setBudgetCuisine(e.target.value as CuisinePreference)}
                    className="w-full bg-[#FAF7F2] border border-[#E6E1D8] rounded-xl px-3 py-2 text-sm text-[#232724] outline-none focus:border-[#3E5F48]"
                  >
                    <option value="All">All Cuisines</option>
                    {CUISINE_OPTIONS.map(c => (
                      <option key={c.value} value={c.value}>
                        {c.flag} {c.label} Cuisine
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#647067] uppercase mb-1.5">Servings</label>
                  <select
                    value={budgetServings}
                    onChange={e => setBudgetServings(parseInt(e.target.value, 10))}
                    className="w-full bg-[#FAF7F2] border border-[#E6E1D8] rounded-xl px-3 py-2 text-sm text-[#232724] outline-none focus:border-[#3E5F48]"
                  >
                    <option value={1}>1 Person</option>
                    <option value={2}>2 People</option>
                    <option value={4}>4 People</option>
                    <option value={6}>6 People</option>
                    <option value={8}>8 People</option>
                  </select>
                </div>
              </div>

              <button
                onClick={handleGenerateBudgetRecipes}
                disabled={budgetLoading}
                className="w-full py-3.5 rounded-2xl bg-[#3E5F48] hover:bg-[#314B39] disabled:opacity-50 text-white font-bold text-sm sm:text-base transition shadow-sm flex items-center justify-center gap-2"
              >
                {budgetLoading ? (
                  <>
                    <RefreshCw className="w-5 h-5 animate-spin" />
                    <span>Finding & Scaling More Budget Recipes...</span>
                  </>
                ) : (
                  <>
                    <DollarSign className="w-5 h-5" />
                    <span>Generate Budget-Friendly Recipes</span>
                  </>
                )}
              </button>

              <div className="flex items-start gap-2 p-3 rounded-xl bg-[#FAF7F2] border border-[#EAE5DC] text-[11px] text-[#647067]">
                <Info className="w-4 h-4 text-[#8C9890] shrink-0 mt-0.5" />
                <span>Prices are approximate local estimates scaled for your selected number of people and may vary by region and seasonal market availability.</span>
              </div>
            </div>

            {/* Budget Error Banner (only shown if zero recipes available) */}
            {budgetError && budgetResults.length === 0 && (
              <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>{budgetError}</span>
                </div>
                <button
                  onClick={handleGenerateBudgetRecipes}
                  className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold transition"
                >
                  Retry
                </button>
              </div>
            )}

            {/* Budget Results Grid */}
            {budgetResults.length > 0 && (
              <div className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xl font-serif font-bold text-[#232724]">Recommended Budget Dishes</h3>
                    <p className="text-xs text-[#647067]">
                      {budgetTier} &bull; {budgetDietary === 'All' ? 'All Diets' : budgetDietary} &bull; {budgetCuisine === 'All' ? 'All Cuisines' : `${budgetCuisine} Cuisine`} &bull; Scaled for {budgetServings} {budgetServings === 1 ? 'Person' : 'People'}
                    </p>
                  </div>
                  <span className="text-xs font-bold px-3 py-1 rounded-full bg-[#EBF2EC] text-[#3E5F48] self-start sm:self-auto">
                    {budgetResults.length} Recipes Ready
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {budgetResults.map(recipe => (
                    <RecipeCard
                      key={recipe.id}
                      recipe={recipe}
                      isFav={isFavourite(recipe.id)}
                      onToggleFav={e => toggleFavourite(recipe, e)}
                      onOpen={() => openRecipeDetails(recipe)}
                      showBudgetHack
                    />
                  ))}
                </div>
              </div>
            )}

          </div>
        )}

        {/* ════════════════════════════════════════════════════
             SECTION 6: FAVOURITES
           ════════════════════════════════════════════════════ */}
        {activeTab === 'favourites' && (
          <div className="space-y-6 max-w-6xl mx-auto">
            
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-3xl font-serif font-bold text-[#232724]">Your Saved Favourites</h2>
                <p className="text-sm text-[#647067] mt-1">Saved recipes stored on your device for fast access</p>
              </div>

              {favourites.length > 0 && (
                <div className="w-full sm:w-64 relative">
                  <Search className="w-4 h-4 absolute left-3 top-3 text-[#8C9890]" />
                  <input
                    type="text"
                    value={favouriteFilter}
                    onChange={e => setFavouriteFilter(e.target.value)}
                    placeholder="Search saved recipes..."
                    className="w-full pl-9 pr-3 py-2 bg-white border border-[#E6E1D8] rounded-xl text-xs outline-none focus:border-[#3E5F48]"
                  />
                </div>
              )}
            </div>

            {filteredFavourites.length === 0 ? (
              <div className="bg-white rounded-3xl p-12 text-center border border-[#E6E1D8] max-w-md mx-auto space-y-4 shadow-xs">
                <div className="w-16 h-16 rounded-full bg-[#FDF0EC] text-[#E76F51] flex items-center justify-center text-3xl mx-auto">
                  ❤️
                </div>
                <h3 className="text-xl font-bold text-[#232724]">No Saved Recipes Yet</h3>
                <p className="text-xs text-[#647067]">
                  Tap the heart icon on any recipe card to save it here for quick kitchen reference.
                </p>
                <button
                  onClick={() => setActiveTab('home')}
                  className="px-6 py-2.5 rounded-full bg-[#3E5F48] hover:bg-[#314B39] text-white text-xs font-semibold transition"
                >
                  Explore Recipes
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredFavourites.map(recipe => (
                  <RecipeCard
                    key={recipe.id}
                    recipe={recipe}
                    isFav={true}
                    onToggleFav={e => toggleFavourite(recipe, e)}
                    onOpen={() => openRecipeDetails(recipe)}
                  />
                ))}
              </div>
            )}

          </div>
        )}

        {/* ════════════════════════════════════════════════════
             SECTION 7: ABOUT CHEFMATE
           ════════════════════════════════════════════════════ */}
        {activeTab === 'about' && (
          <div className="max-w-4xl mx-auto space-y-8">
            
            <div className="bg-white rounded-3xl p-8 sm:p-10 border border-[#E6E1D8] shadow-xs space-y-6">
              <div>
                <div className="inline-block px-3 py-1 rounded-full bg-[#EBF2EC] text-[#3E5F48] text-xs font-bold mb-2">
                  About the Platform
                </div>
                <h2 className="text-3xl font-serif font-bold text-[#232724]">ChefMate – Personal AI Cooking Assistant</h2>
                <p className="text-base text-[#E76F51] font-semibold mt-1">"Turn Your Ingredients into Delicious Meals!"</p>
              </div>

              <p className="text-sm text-[#5A665E] leading-relaxed">
                ChefMate is designed to take the stress and guesswork out of cooking. Whether you have just three ingredients left in the fridge or you're planning dinner on a tight budget, ChefMate provides immediate, foolproof recipes with clear preparation steps and chef tips.
              </p>

              <div className="pt-4 border-t border-[#EAE5DC] space-y-4">
                <h3 className="text-lg font-bold text-[#232724] flex items-center gap-2">
                  <SlidersHorizontal className="w-5 h-5 text-[#3E5F48]" />
                  <span>Key Platform Features</span>
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#EAE5DC] space-y-1">
                    <strong className="text-[#3E5F48] block text-sm">Ingredient-Based Cooking</strong>
                    <p className="text-[#647067]">
                      Enter items you already own to prevent food waste and avoid last-minute trips to the grocery store.
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#EAE5DC] space-y-1">
                    <strong className="text-[#3E5F48] block text-sm">Interactive Conversational Chef</strong>
                    <p className="text-[#647067]">
                      Get instant advice on ingredient swaps (e.g. butter for oil), spice adjustments, and equipment alternatives.
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#EAE5DC] space-y-1">
                    <strong className="text-[#3E5F48] block text-sm">Budget Estimates & Hacks</strong>
                    <p className="text-[#647067]">
                      Realistic approximate costs per serving with clever pantry-stretching techniques for economical cooking.
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#EAE5DC] space-y-1">
                    <strong className="text-[#3E5F48] block text-sm">Offline Favourites</strong>
                    <p className="text-[#647067]">
                      Save recipes locally in your browser for instant access anytime without requiring an account.
                    </p>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-800 space-y-1">
                <strong>Food Safety Reminder:</strong> Always check food packaging for allergen information and cross-contamination warnings. Cooking times and costs are approximate estimates.
              </div>

            </div>

          </div>
        )}

      </main>

      {/* ─── RECIPE DETAIL MODAL ─── */}
      {activeRecipeModal && (
        <div 
          onClick={() => setActiveRecipeModal(null)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
        >
          <div 
            ref={modalScrollRef}
            onClick={e => e.stopPropagation()}
            className="bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-[#E6E1D8] relative"
          >
            {/* Modal Close Button */}
            <button
              onClick={() => setActiveRecipeModal(null)}
              className="absolute top-4 right-4 z-20 w-9 h-9 rounded-full bg-white/90 backdrop-blur-md text-[#232724] hover:bg-white shadow-md flex items-center justify-center transition"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Recipe Image Banner with Multi-Photo Gallery */}
            <div className="relative h-64 sm:h-76 w-full bg-[#EFECE6]">
              <img
                src={activeModalGallery[activeModalImageIndex] || activeRecipeModal.imageUrl}
                alt={`${activeRecipeModal.name} photo ${activeModalImageIndex + 1}`}
                onError={e => {
                  e.currentTarget.src = FALLBACK_FOOD_SVG;
                }}
                className="w-full h-full object-cover transition duration-300"
              />

              {/* Photo Counter Pill */}
              {activeModalGallery.length > 1 && (
                <div className="absolute top-4 left-4 z-20 px-3 py-1 rounded-full bg-black/60 backdrop-blur-md text-white text-xs font-semibold flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5" />
                  <span>{activeModalImageIndex + 1} / {activeModalGallery.length} Photos</span>
                </div>
              )}

              {/* Prev / Next Gallery Arrows */}
              {activeModalGallery.length > 1 && (
                <>
                  <button
                    onClick={e => {
                      e.stopPropagation();
                      setActiveModalImageIndex(prev => (prev - 1 + activeModalGallery.length) % activeModalGallery.length);
                    }}
                    className="absolute left-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-white/85 hover:bg-white text-[#232724] shadow-md flex items-center justify-center transition"
                    title="Previous photo"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    onClick={e => {
                      e.stopPropagation();
                      setActiveModalImageIndex(prev => (prev + 1) % activeModalGallery.length);
                    }}
                    className="absolute right-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-white/85 hover:bg-white text-[#232724] shadow-md flex items-center justify-center transition"
                    title="Next photo"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}

              <div className="absolute inset-0 bg-linear-to-t from-black/75 via-transparent to-transparent flex items-end p-6 pointer-events-none">
                <div className="text-white space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#3E5F48] font-bold">
                      {activeRecipeModal.category}
                    </span>
                    {activeRecipeModal.cuisine && (
                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-white/20 backdrop-blur-xs font-bold">
                        {activeRecipeModal.cuisine}
                      </span>
                    )}
                    <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#E76F51] font-bold">
                      {activeRecipeModal.difficulty}
                    </span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-serif font-bold text-white leading-tight">
                    {activeRecipeModal.name}
                  </h2>
                </div>
              </div>
            </div>

            {/* Interactive Thumbnail Gallery Strip */}
            {activeModalGallery.length > 1 && (
              <div className="px-6 pt-4 pb-1 flex items-center gap-2.5 overflow-x-auto no-scrollbar bg-white">
                {activeModalGallery.map((imgUrl, idx) => (
                  <button
                    key={idx}
                    onClick={() => setActiveModalImageIndex(idx)}
                    className={`relative w-20 h-14 sm:w-24 sm:h-16 rounded-xl overflow-hidden shrink-0 border-2 transition ${
                      activeModalImageIndex === idx
                        ? 'border-[#3E5F48] ring-2 ring-[#3E5F48]/30 scale-[1.03]'
                        : 'border-[#E6E1D8] opacity-75 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={imgUrl}
                      alt={`${activeRecipeModal.name} thumbnail ${idx + 1}`}
                      onError={e => {
                        e.currentTarget.src = FALLBACK_FOOD_SVG;
                      }}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}

            <div className="p-6 sm:p-8 space-y-6">
              
              {/* Tagline */}
              <p className="text-sm text-[#5A665E] italic">
                "{activeRecipeModal.tagline}"
              </p>

              {/* Specs & Serving Scaler */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-2xl bg-[#FAF7F2] border border-[#EAE5DC] text-center">
                <div>
                  <span className="block text-[10px] uppercase font-bold text-[#8C9890]">Prep Time</span>
                  <span className="text-sm font-bold text-[#232724]">{activeRecipeModal.prepTime}</span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase font-bold text-[#8C9890]">Cook Time</span>
                  <span className="text-sm font-bold text-[#232724]">{activeRecipeModal.cookTime}</span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase font-bold text-[#8C9890]">Servings</span>
                  <div className="flex items-center justify-center gap-1.5 mt-0.5">
                    <button
                      onClick={() => setModalServingMultiplier(prev => Math.max(0.5, prev - 0.5))}
                      className="w-5 h-5 rounded-full bg-white border border-[#D5CEC2] text-xs font-bold flex items-center justify-center hover:bg-[#EBF2EC]"
                    >
                      -
                    </button>
                    <span className="text-sm font-bold text-[#232724]">
                      {Math.round(activeRecipeModal.servings * modalServingMultiplier)}
                    </span>
                    <button
                      onClick={() => setModalServingMultiplier(prev => prev + 0.5)}
                      className="w-5 h-5 rounded-full bg-white border border-[#D5CEC2] text-xs font-bold flex items-center justify-center hover:bg-[#EBF2EC]"
                    >
                      +
                    </button>
                  </div>
                </div>
                <div>
                  <span className="block text-[10px] uppercase font-bold text-[#8C9890]">Est. Cost</span>
                  <span className="text-sm font-bold text-[#3E5F48]">
                    {activeRecipeModal.estimatedCost?.amount || 'Approx. $3'}
                  </span>
                </div>
              </div>

              {/* Dietary Badges */}
              <div className="flex flex-wrap items-center gap-2">
                {activeRecipeModal.dietaryTags?.map(tag => (
                  <span key={tag} className="text-xs px-2.5 py-1 rounded-full bg-[#EBF2EC] text-[#3E5F48] font-semibold">
                    ✓ {tag}
                  </span>
                ))}
              </div>

              {/* Ingredients Checklist */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-bold text-base text-[#232724] flex items-center gap-2">
                    <Utensils className="w-4 h-4 text-[#3E5F48]" />
                    <span>Complete Ingredient List</span>
                  </h3>
                  <span className="text-xs text-[#8C9890]">Check off items as you prep</span>
                </div>

                <ul className="space-y-2 bg-[#FAF9F6] p-4 rounded-2xl border border-[#EAE5DC]">
                  {activeRecipeModal.ingredientsList.map((ing, i) => {
                    const isChecked = Boolean(checkedIngredients[ing.item]);
                    const scaledQty = scaleQuantity(ing.quantity, modalServingMultiplier);
                    return (
                      <li key={i} className="flex items-center justify-between text-xs sm:text-sm">
                        <label className="flex items-center gap-2.5 cursor-pointer flex-1">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {
                              setCheckedIngredients(prev => ({
                                ...prev,
                                [ing.item]: !prev[ing.item]
                              }));
                            }}
                            className="rounded-sm text-[#3E5F48] focus:ring-[#3E5F48]"
                          />
                          <span className={isChecked ? 'line-through text-[#8C9890]' : 'text-[#232724]'}>
                            <strong className="font-semibold">{scaledQty}</strong> {ing.item}
                          </span>
                        </label>
                        {ing.inPantry ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                            In Pantry
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                            Additional
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* Step-by-Step Instructions */}
              <div>
                <h3 className="font-bold text-base text-[#232724] flex items-center gap-2 mb-3">
                  <Flame className="w-4 h-4 text-[#E76F51]" />
                  <span>Step-by-Step Cooking Instructions</span>
                </h3>

                <ol className="space-y-3">
                  {activeRecipeModal.instructions.map((step, idx) => (
                    <li key={idx} className="flex gap-3 text-xs sm:text-sm text-[#333C36] leading-relaxed">
                      <span className="w-6 h-6 rounded-full bg-[#EBF2EC] text-[#3E5F48] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </div>

              {/* Chef Cooking Tips */}
              {activeRecipeModal.cookingTips && activeRecipeModal.cookingTips.length > 0 && (
                <div className="p-4 rounded-2xl bg-[#FDF0EC] border border-[#FADBD0] space-y-2">
                  <h4 className="text-xs font-bold text-[#E76F51] uppercase flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4" /> Cooking Tips & Chef's Secrets
                  </h4>
                  <ul className="text-xs text-[#552B20] space-y-1 pl-4 list-disc">
                    {activeRecipeModal.cookingTips.map((tip, i) => (
                      <li key={i}>{tip}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Ask Chef Follow-up Drawer */}
              <div className="p-4 rounded-2xl bg-[#FAF7F2] border border-[#EAE5DC] space-y-3">
                <h4 className="text-xs font-bold text-[#3E5F48] uppercase flex items-center gap-1.5">
                  <ChefHat className="w-4 h-4" /> Ask ChefMate About This Recipe
                </h4>
                
                <div className="flex flex-wrap gap-1.5">
                  <button
                    onClick={() => handleAskAssistant('Can I replace butter with oil in this recipe?')}
                    className="text-[11px] px-2.5 py-1 rounded-full bg-white border border-[#D5CEC2] hover:border-[#3E5F48] text-[#556359] transition"
                  >
                    🧈 Replace butter with oil?
                  </button>
                  <button
                    onClick={() => handleAskAssistant('How can I make this less spicy?')}
                    className="text-[11px] px-2.5 py-1 rounded-full bg-white border border-[#D5CEC2] hover:border-[#3E5F48] text-[#556359] transition"
                  >
                    🌶️ Make it less spicy?
                  </button>
                  <button
                    onClick={() => handleAskAssistant('Can I cook this without an oven?')}
                    className="text-[11px] px-2.5 py-1 rounded-full bg-white border border-[#D5CEC2] hover:border-[#3E5F48] text-[#556359] transition"
                  >
                    🍳 Cook without oven?
                  </button>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={assistantQuestion}
                    onChange={e => setAssistantQuestion(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') handleAskAssistant();
                    }}
                    placeholder="Ask question (e.g. 'Can I add carrots?')"
                    className="flex-1 bg-white border border-[#E6E1D8] rounded-xl px-3 py-2 text-xs outline-none focus:border-[#3E5F48]"
                  />
                  <button
                    onClick={() => handleAskAssistant()}
                    disabled={assistantLoading || !assistantQuestion.trim()}
                    className="px-4 py-2 rounded-xl bg-[#3E5F48] hover:bg-[#314B39] disabled:opacity-50 text-white text-xs font-semibold transition"
                  >
                    {assistantLoading ? 'Asking...' : 'Ask'}
                  </button>
                </div>

                {assistantAnswer && (
                  <div className="p-3 rounded-xl bg-white border border-[#EAE5DC] text-xs text-[#232724] leading-relaxed whitespace-pre-line">
                    <strong>👨‍🍳 Chef's Answer:</strong> {formatRichText(assistantAnswer)}
                  </div>
                )}
              </div>

              {/* More Dishes Like This Section */}
              <div className="p-4 rounded-2xl bg-[#FAF9F6] border border-[#EAE5DC] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-[#232724] uppercase flex items-center gap-1.5">
                      <Utensils className="w-4 h-4 text-[#E76F51]" />
                      <span>
                        More {activeRecipeModal.cuisine ? `${activeRecipeModal.cuisine} ` : ''}Dishes & Related Recipes
                      </span>
                    </h4>
                    <p className="text-[11px] text-[#647067] mt-0.5">
                      Click any dish to explore its recipe & photo gallery, or generate fresh AI dishes
                    </p>
                  </div>
                  <button
                    onClick={() => handleLoadMoreDishesForRecipe(activeRecipeModal)}
                    disabled={modalRelatedLoading}
                    className="px-3 py-1.5 rounded-xl bg-[#EBF2EC] hover:bg-[#D7E6DA] disabled:opacity-50 text-[#3E5F48] text-xs font-bold transition flex items-center gap-1.5"
                  >
                    {modalRelatedLoading ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 text-[#E76F51]" />
                    )}
                    <span>{modalRelatedLoading ? 'Generating...' : 'Generate More AI Dishes'}</span>
                  </button>
                </div>

                {modalRelatedError && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                    {modalRelatedError}
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(modalRelatedAiDishes.length > 0 ? modalRelatedAiDishes : relatedDishesForModal).map(rel => (
                    <div
                      key={rel.id}
                      onClick={() => openRecipeDetails(rel)}
                      className="flex items-center gap-3 p-2.5 rounded-xl bg-white border border-[#E6E1D8] hover:border-[#3E5F48] transition cursor-pointer group"
                    >
                      <img
                        src={rel.imageUrl}
                        alt={rel.name}
                        onError={e => {
                          e.currentTarget.src = FALLBACK_FOOD_SVG;
                        }}
                        className="w-16 h-16 rounded-lg object-cover shrink-0 bg-[#EFECE6]"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1 mb-0.5">
                          {rel.cuisine && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-[#FDF0EC] text-[#E76F51]">
                              {rel.cuisine}
                            </span>
                          )}
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-[#EBF2EC] text-[#3E5F48]">
                            {rel.category}
                          </span>
                        </div>
                        <h5 className="text-xs font-bold text-[#232724] group-hover:text-[#3E5F48] truncate">
                          {rel.name}
                        </h5>
                        <p className="text-[10px] text-[#647067] mt-0.5">
                          ⏱️ {rel.totalTime || rel.cookTime} &bull; 📷 4 photos
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Action Buttons: Save, Print */}
              <div className="flex items-center justify-between pt-4 border-t border-[#EAE5DC]">
                <button
                  onClick={() => toggleFavourite(activeRecipeModal)}
                  className={`px-4 py-2.5 rounded-xl font-semibold text-xs sm:text-sm flex items-center gap-1.5 transition ${
                    isFavourite(activeRecipeModal.id)
                      ? 'bg-[#E76F51] text-white'
                      : 'bg-[#FAF7F2] text-[#232724] border border-[#E6E1D8] hover:bg-[#EBF2EC]'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${isFavourite(activeRecipeModal.id) ? 'fill-white' : ''}`} />
                  <span>{isFavourite(activeRecipeModal.id) ? 'Saved in Favourites' : 'Save to Favourites'}</span>
                </button>

                <button
                  onClick={() => window.print()}
                  className="px-4 py-2.5 rounded-xl bg-[#FAF7F2] border border-[#E6E1D8] text-[#232724] hover:bg-[#EBF2EC] font-semibold text-xs sm:text-sm flex items-center gap-1.5 transition"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Recipe</span>
                </button>
              </div>

            </div>
          </div>
        </div>
      )}

      {/* ─── CLEAN FOOTER ─── */}
      <footer className="bg-white border-t border-[#E6E1D8] py-8 text-center text-xs text-[#647067] space-y-2 mt-auto">
        <div className="flex items-center justify-center gap-2 font-bold text-sm text-[#232724]">
          <ChefHat className="w-4 h-4 text-[#3E5F48]" />
          <span>ChefMate &bull; Your Personal AI Cooking Assistant</span>
        </div>
        <p>Turn Your Ingredients into Delicious Meals! &bull; Helping you cook fresh, wholesome food every day</p>
        <p className="text-[11px] text-[#8C9890]">
          Always verify food packaging labels for allergen safety and cross-contamination risks
        </p>
      </footer>

    </div>
  );
}

// ─── REUSABLE RECIPE CARD COMPONENT ───
interface RecipeCardProps {
  recipe: Recipe;
  isFav: boolean;
  onToggleFav: (e: React.MouseEvent) => void;
  onOpen: () => void;
  showIngredientBreakdown?: boolean;
  showBudgetHack?: boolean;
}

function RecipeCard({
  recipe,
  isFav,
  onToggleFav,
  onOpen,
  showIngredientBreakdown,
  showBudgetHack
}: RecipeCardProps) {
  // Key ingredients preview string
  const ingredientsSummary = recipe.ingredientsList && recipe.ingredientsList.length > 0
    ? recipe.ingredientsList.slice(0, 4).map(i => i.item).join(', ')
    : (recipe.matchedIngredients?.slice(0, 4).join(', ') || 'Fresh ingredients');

  return (
    <div
      onClick={onOpen}
      className="group bg-white rounded-3xl overflow-hidden border border-[#E6E1D8] shadow-xs hover:shadow-md hover:-translate-y-1 transition duration-200 cursor-pointer flex flex-col"
    >
      {/* Food Photo Container */}
      <div className="relative h-48 w-full bg-[#EFECE6] overflow-hidden">
        <img
          src={recipe.imageUrl}
          alt={recipe.name}
          onError={e => {
            e.currentTarget.src = FALLBACK_FOOD_SVG;
          }}
          className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
          loading="lazy"
        />
        {/* Multi-Photo Gallery Badge */}
        <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/55 backdrop-blur-xs text-white text-[10px] font-bold flex items-center gap-1">
          <Camera className="w-3 h-3" />
          <span>{getRecipeGallery(recipe).length} photos</span>
        </div>

        {/* Heart Favourite Button */}
        <button
          onClick={onToggleFav}
          className="absolute top-3 right-3 w-9 h-9 rounded-full bg-white/90 backdrop-blur-xs shadow-sm flex items-center justify-center transition hover:scale-110"
          title={isFav ? 'Remove from Favourites' : 'Save to Favourites'}
        >
          <Heart
            className={`w-4 h-4 transition ${
              isFav ? 'text-[#E76F51] fill-[#E76F51]' : 'text-[#8C9890] hover:text-[#E76F51]'
            }`}
          />
        </button>

        {/* Category, Cuisine & Difficulty Badges */}
        <div className="absolute bottom-3 left-3 flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-black/60 text-white backdrop-blur-xs">
            {recipe.category}
          </span>
          {recipe.cuisine && (
            <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#E76F51]/90 text-white backdrop-blur-xs">
              {recipe.cuisine}
            </span>
          )}
          <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#3E5F48]/90 text-white backdrop-blur-xs">
            {recipe.difficulty}
          </span>
        </div>
      </div>

      {/* Recipe Body */}
      <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
        <div>
          <h3 className="font-serif font-bold text-lg text-[#232724] group-hover:text-[#3E5F48] transition leading-snug">
            {recipe.name}
          </h3>
          <p className="text-xs text-[#647067] line-clamp-2 mt-1 leading-relaxed">
            {recipe.tagline}
          </p>
        </div>

        {/* Ingredients Summary */}
        <div className="pt-2 border-t border-[#EAE5DC] text-[11px] text-[#556359]">
          <span className="font-bold text-[#232724] block mb-0.5">Ingredients:</span>
          <p className="line-clamp-2 text-[#647067]">{ingredientsSummary}</p>
        </div>

        {/* Matched vs Missing breakdown */}
        {showIngredientBreakdown && recipe.matchedIngredients && (
          <div className="pt-2 border-t border-[#EAE5DC] text-[11px] space-y-1">
            <div className="flex items-center gap-1 text-emerald-800">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate"><strong>Uses:</strong> {recipe.matchedIngredients.join(', ')}</span>
            </div>
            {recipe.missingIngredients && recipe.missingIngredients.length > 0 && (
              <div className="flex items-center gap-1 text-amber-800">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate"><strong>Extra:</strong> {recipe.missingIngredients.join(', ')}</span>
              </div>
            )}
          </div>
        )}

        {/* Budget hack if applicable */}
        {showBudgetHack && recipe.budgetSavingHack && (
          <div className="p-2 rounded-xl bg-[#FAF7F2] border border-[#EAE5DC] text-[11px] text-[#556359]">
            💡 <strong>Saving Hack:</strong> {recipe.budgetSavingHack}
          </div>
        )}

        {/* Specs Row */}
        <div className="pt-2 border-t border-[#EAE5DC] flex items-center justify-between text-xs text-[#647067]">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1 font-semibold text-[#232724]">
              <Clock className="w-3.5 h-3.5 text-[#3E5F48]" />
              {recipe.totalTime || recipe.cookTime}
            </span>
            <span className="flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-[#3E5F48]" />
              {recipe.servings} serv
            </span>
          </div>

          <button
            onClick={e => {
              e.stopPropagation();
              onOpen();
            }}
            className="px-3.5 py-1.5 rounded-full bg-[#EBF2EC] text-[#3E5F48] hover:bg-[#3E5F48] hover:text-white font-bold text-xs transition"
          >
            View Recipe
          </button>
        </div>
      </div>
    </div>
  );
}

// Helper to render **bold** spans cleanly without raw markdown asterisks
function formatRichText(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i} className="font-semibold">{part.slice(2, -2)}</strong>;
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}
