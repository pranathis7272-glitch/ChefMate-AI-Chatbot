import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

app.use(express.json());

// Initialize Google Gemini API on server side
const apiKey = process.env.GEMINI_API_KEY;
let ai: GoogleGenAI | null = null;

if (apiKey) {
  ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// System instruction for ChefMate
const CHEF_SYSTEM_INSTRUCTION = `You are ChefMate, an enthusiastic, practical, and highly knowledgeable personal AI cooking assistant.
Your motto is: "Turn Your Ingredients into Delicious Meals!"

Core Personality & Guidelines:
1. Warm, encouraging, beginner-friendly, and practical.
2. Give clear, foolproof cooking instructions with exact heat levels (low, medium, high) and timings.
3. When given a list of available ingredients, maximize their use and clearly highlight any additional or missing ingredients required.
4. Adapt recipes to user's dietary preferences (Vegetarian, Vegan, Eggetarian, Non-vegetarian) and strictly respect allergy exclusions.
5. FOOD SAFETY FIRST:
   - Never recommend consuming spoiled, expired, or unsafe food.
   - Always remind users to verify food labels and be mindful of cross-contamination risks when dealing with allergies.
   - Explain food safety precautions (safe internal meat temperatures, washing produce, cross-contamination) when relevant.
6. HONEST ESTIMATES:
   - Clearly label all cooking times, preparation times, and costs as APPROXIMATE estimates that vary by location and stove type.
   - Never invent false nutritional claims.
7. If a user's request is ambiguous or underspecified, give a reasonable recommendation and ask 1 helpful clarifying question.`;

const IMAGE_KEYWORDS_LIST =
  'biryani, paneer, butter_chicken, dal, samosa, dosa, naan_curry, chana, poha, pakora, kheer, gulab_jamun, tandoori, cake, tiramisu, risotto, bruschetta, pesto_pasta, carbonara, lasagna, focaccia, minestrone, caprese, frittata, margherita_pizza, gelato, greek_salad, souvlaki, spanakopita, tzatziki_pita, greek_yogurt, eggplant_dish, ceviche, lomo, empanada, quinoa_salad, biscuit_cookies, pastel_nata, seafood_portuguese, caldo_verde_soup, seafood_grill, steak_roast, paella, tapas_patatas, tortilla_patata, churros, sushi, ramen, bento_teriyaki, katsu_curry, gyoza, onigiri_rice, tempura_shrimp, matcha_dessert, kebab, meze, shakshuka, baklava, pide_flatbread, dumplings, noodles, kung_pao, dimsum_steamed, peking_noodles, croissant, crepe, ratatouille, quiche, tart_pastry, creme_brulee, macaron, french_toast_crepe, salmon_herb, nasi_goreng, satay, rendang, gado, coconut_curry, avocado_toast, fresh_fruit_bowl, vegan_bowl, smoothie_oat, grilled_chicken, rice, pasta, salad, soup, curry, stirfry, sandwich, bowl, pancakes, chicken, roasted, dessert, pizza, tacos, baked, breakfast';

// Helper to parse JSON safely even if wrapped in markdown fences
function parseJsonResponse<T>(rawText: string, fallback: T): T {
  let clean = (rawText || '').trim();
  if (clean.startsWith('```json')) {
    clean = clean.replace(/^```json\s*/i, '').replace(/\s*```$/, '');
  } else if (clean.startsWith('```')) {
    clean = clean.replace(/^```\s*/, '').replace(/\s*```$/, '');
  }
  try {
    return JSON.parse(clean) as T;
  } catch {
    // Try finding first [ or { block
    const arrStart = clean.indexOf('[');
    const objStart = clean.indexOf('{');
    const start =
      arrStart !== -1 && (objStart === -1 || arrStart < objStart) ? arrStart : objStart;
    if (start !== -1) {
      const endChar = clean[start] === '[' ? ']' : '}';
      const end = clean.lastIndexOf(endChar);
      if (end > start) {
        try {
          return JSON.parse(clean.slice(start, end + 1)) as T;
        } catch {}
      }
    }
    return fallback;
  }
}

// Helper function to call Gemini with fast timeout and model fallback on transient 503/429/timeout
async function callGeminiWithFallback(params: {
  contents: any;
  config?: any;
}): Promise<string> {
  if (!ai) {
    throw new Error('Gemini API key is not configured. Please set GEMINI_API_KEY in Settings > Secrets.');
  }

  const modelsToTry = [
    'gemini-4-hydrogen',
    'gemini-3.6-flash',
    'gemini-3.5-flash',
    'gemini-3-flash-preview',
    'gemini-3.1-flash-lite',
    'gemini-flash-lite-latest',
  ];
  let lastError: any = null;

  for (let pass = 0; pass < 3; pass++) {
    if (pass > 0) {
      await new Promise(resolve => setTimeout(resolve, pass * 2000));
    }
    let sawTransientError = false;
    for (const model of modelsToTry) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30000);
      try {
        const response = await ai.models.generateContent({
          model,
          contents: params.contents,
          config: {
            ...(params.config || {}),
            abortSignal: controller.signal,
          },
        });
        clearTimeout(timer);
        if (response.text) {
          return response.text;
        }
      } catch (err: any) {
        clearTimeout(timer);
        lastError = err;
        const errMsg = err?.message || '';
        if (/503|429|high demand|UNAVAILABLE|RESOURCE_EXHAUSTED|abort/i.test(errMsg)) {
          sawTransientError = true;
        }
        console.warn(`[ChefMate AI] Pass ${pass + 1} Model ${model} failed: ${errMsg.slice(0, 180)}`);
      }
    }
    if (!sawTransientError) break;
  }

  let displayMessage = lastError?.message || 'Gemini service is temporarily unavailable.';
  try {
    const parsed = JSON.parse(displayMessage);
    if (parsed.error?.message) {
      displayMessage = parsed.error.message;
    }
  } catch {}

  throw new Error(displayMessage);
}

// Shared recipe item schema for Gemini structured JSON output
const RECIPE_OBJECT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    id: { type: Type.STRING },
    name: { type: Type.STRING },
    tagline: { type: Type.STRING },
    category: { type: Type.STRING, description: 'Breakfast, Lunch, Dinner, Snacks, Desserts, or Healthy Meals' },
    cuisine: {
      type: Type.STRING,
      description: 'Indian, Italian, Greek, Peruvian, Portuguese, Spanish, Japanese, Turkish, Chinese, French, Indonesian, or Global',
    },
    prepTime: { type: Type.STRING },
    cookTime: { type: Type.STRING },
    totalTime: { type: Type.STRING },
    difficulty: { type: Type.STRING, description: 'Easy, Medium, or Hard' },
    servings: { type: Type.INTEGER },
    estimatedCost: {
      type: Type.OBJECT,
      properties: {
        amount: { type: Type.STRING },
        perServing: { type: Type.STRING },
        note: { type: Type.STRING },
      },
      required: ['amount', 'perServing', 'note'],
    },
    matchedIngredients: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    missingIngredients: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    ingredientsList: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          item: { type: Type.STRING },
          quantity: { type: Type.STRING },
          inPantry: { type: Type.BOOLEAN },
        },
        required: ['item', 'quantity', 'inPantry'],
      },
    },
    instructions: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    cookingTips: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    budgetSavingHack: { type: Type.STRING },
    dietaryTags: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    imageKeyword: {
      type: Type.STRING,
      description: 'A distinct matching food image keyword from the allowed list in the prompt.',
    },
  },
  required: [
    'id',
    'name',
    'tagline',
    'category',
    'cuisine',
    'prepTime',
    'cookTime',
    'totalTime',
    'difficulty',
    'servings',
    'estimatedCost',
    'ingredientsList',
    'instructions',
    'cookingTips',
    'dietaryTags',
    'imageKeyword',
  ],
};

// 1. Health check & configuration status
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    appName: 'ChefMate AI',
    hasApiKey: Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY'),
    timestamp: new Date().toISOString(),
  });
});

// 2. Chatbot endpoint (returns conversational reply + optional structured recipe cards with images!)
app.post('/api/chat', async (req, res) => {
  try {
    const { message, history = [], dietaryPreference, cuisine = 'All', allergies } = req.body;

    if (!message || typeof message !== 'string') {
      res.status(400).json({ error: 'Message is required.' });
      return;
    }

    let contextPrompt = '';
    if (dietaryPreference && dietaryPreference !== 'All') {
      contextPrompt += `User Dietary Preference: ${dietaryPreference}. `;
    }
    if (cuisine && cuisine !== 'All') {
      contextPrompt += `Preferred Cuisine: ${cuisine}. `;
    }
    if (allergies) {
      contextPrompt += `User Allergies / Avoided Ingredients: ${allergies}. `;
    }

    const contents: any[] = [];
    if (history && Array.isArray(history) && history.length > 0) {
      for (const item of history.slice(-8)) {
        contents.push({
          role: item.role === 'user' ? 'user' : 'model',
          parts: [{ text: item.text }],
        });
      }
    }

    const chatDirective = `Respond as a JSON object with:
- "reply": Your warm, helpful conversational answer in plain readable text (avoid raw markdown symbols; use clear sentences or numbered lines).
- "recipes": An array of 1 to 2 distinct complete Recipe objects ONLY IF the user is asking for a recipe, meal idea, or what to cook with ingredients. Each recipe must use a DIFFERENT imageKeyword from: ${IMAGE_KEYWORDS_LIST}. If the user is asking a general cooking question (like substituting butter with oil, spice fixes, storage, etc.), return an empty array [] for "recipes".`;

    const currentPrompt = `${contextPrompt ? `[Context: ${contextPrompt}]\n` : ''}User: ${message}\n\n${chatDirective}`;

    contents.push({
      role: 'user',
      parts: [{ text: currentPrompt }],
    });

    const rawText = await callGeminiWithFallback({
      contents,
      config: {
        systemInstruction: CHEF_SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reply: { type: Type.STRING },
            recipes: {
              type: Type.ARRAY,
              items: RECIPE_OBJECT_SCHEMA,
            },
          },
          required: ['reply', 'recipes'],
        },
      },
    });

    const parsed = parseJsonResponse<{ reply?: string; recipes?: any[] }>(rawText, {});
    const reply = parsed.reply || rawText || "I'm sorry, I couldn't generate a cooking response. Please try again!";
    const recipes = Array.isArray(parsed.recipes) ? parsed.recipes : [];

    res.json({ reply, recipes });
  } catch (err: any) {
    console.error('Chat error:', err);
    res.status(500).json({
      error: err.message || 'Failed to process chat message with Gemini AI.',
    });
  }
});

// 3. Ingredient-Based or Dish-Search Recipe Generator
app.post('/api/recipes/by-ingredients', async (req, res) => {
  try {
    const {
      ingredients = [],
      dietaryPreference = 'All',
      cuisine = 'All',
      allergies = '',
      maxTimeMinutes,
      servings = 2,
      excludeRecipes = [],
    } = req.body;

    if (!Array.isArray(ingredients) || ingredients.length === 0) {
      res.status(400).json({ error: 'Please provide at least one ingredient or dish name.' });
      return;
    }

    const excludedNames: string[] = Array.isArray(excludeRecipes)
      ? Array.from(
          new Set(
            excludeRecipes
              .filter((n): n is string => typeof n === 'string' && n.trim().length > 0)
              .map(n => n.trim())
          )
        ).slice(0, 50)
      : [];

    const cuisineRule =
      cuisine && cuisine !== 'All'
        ? `Focus strongly on authentic ${cuisine} cuisine dishes, techniques, and flavors.`
        : `Include a delicious mix across Indian, Italian, Greek, Peruvian, Portuguese, Spanish, Japanese, Turkish, Chinese, French, and Indonesian cuisines where relevant.`;

    const exclusionRule =
      excludedNames.length > 0
        ? `- CRITICAL ANTI-REPEAT RULE: Do NOT repeat, copy, or slightly rename ANY of these dishes: [${excludedNames.join(', ')}]. Invent 100% distinct recipes centered specifically on the input [${ingredients.join(', ')}].`
        : '';

    const prompt = `Generate 5 to 6 distinct, delicious, and realistic recipes that use these ingredients or match this dish request:
Input: ${ingredients.join(', ')}
Dietary Preference: ${dietaryPreference}
Cuisine Preference: ${cuisine}
Allergies/Avoid: ${allergies || 'None'}
Serving Size: ${servings} persons
${maxTimeMinutes ? `Maximum Total Time: ${maxTimeMinutes} minutes` : ''}

Strict Rules:
- ${cuisineRule}
- Strictly obey Dietary Preference (${dietaryPreference}): e.g. if Vegan, zero dairy, butter, paneer, ghee, eggs, honey, or meat; include "${dietaryPreference}" in dietaryTags.
- Every single recipe MUST prominently feature and center around the entered ingredients (${ingredients.join(', ')}). Maximize using ALL entered ingredients wherever possible, and span varied styles (e.g., main curry/skillet, rice/noodle bowl, soup/stew, appetizer/snack, flatbread/wrap, baked/roasted).
- If the user entered a specific dish name (e.g. "Paneer Butter Masala" or "Pasta"), generate that requested recipe and complementary variations.
${exclusionRule}
- Clearly separate matchedIngredients (which of the user's entered ingredients are used) from missingIngredients (additional items or seasonings needed).
- Provide realistic preparation time, cooking time, difficulty level ('Easy', 'Medium', or 'Hard'), and approximate estimated cost.
- Keep instructions clear and concise (4-6 steps per recipe).
- Give each recipe a UNIQUE imageKeyword from: ${IMAGE_KEYWORDS_LIST} so every dish displays a different matching food photograph.`;

    const rawText = await callGeminiWithFallback({
      contents: prompt,
      config: {
        systemInstruction: CHEF_SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: RECIPE_OBJECT_SCHEMA,
        },
      },
    });

    const parsedRecipes = parseJsonResponse<any[]>(rawText, []);
    const normalizeName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const excludedSet = new Set(excludedNames.map(normalizeName));

    // Deduplicate within the returned batch by normalized name
    const seenInBatch = new Set<string>();
    const uniqueBatch = parsedRecipes.filter(r => {
      const norm = normalizeName(String(r?.name || ''));
      if (!norm || seenInBatch.has(norm)) return false;
      seenInBatch.add(norm);
      return true;
    });

    // Drop any recipe matching a previously excluded dish name when fresh recipes exist
    const nonExcluded = uniqueBatch.filter(r => !excludedSet.has(normalizeName(String(r?.name || ''))));
    const recipes = nonExcluded.length > 0 ? nonExcluded : uniqueBatch;

    res.json({ recipes });
  } catch (err: any) {
    console.error('Ingredient recipe generation error:', err);
    res.status(500).json({
      error: err.message || 'The AI recipe generator is currently unavailable. Please try again.',
    });
  }
});

// 4. Category-Based Recipe Generator
app.post('/api/recipes/by-category', async (req, res) => {
  try {
    const {
      category = 'Breakfast',
      dietaryPreference = 'All',
      cuisine = 'All',
      allergies = '',
    } = req.body;

    const cuisineDirective =
      cuisine && cuisine !== 'All'
        ? `All 3 recipes must be authentic ${cuisine} cuisine dishes in the ${category} category.`
        : `Include a diverse mix of global cuisines (such as Italian, Greek, Peruvian, Portuguese, Spanish, Japanese, Turkish, Chinese, French, Indonesian, and Indian).`;

    const prompt = `Generate 3 distinct, popular, and easy-to-cook recipes for the category: "${category}".
Dietary Preference: ${dietaryPreference}
Cuisine Style: ${cuisine}
Allergies/Avoid: ${allergies || 'None'}
- ${cuisineDirective}
- Strictly respect Dietary Preference (${dietaryPreference}) and include it in dietaryTags.
- Give each of the 3 recipes a DIFFERENT imageKeyword from: ${IMAGE_KEYWORDS_LIST} so all 3 recipes have distinct food photos.`;

    const rawText = await callGeminiWithFallback({
      contents: prompt,
      config: {
        systemInstruction: CHEF_SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: RECIPE_OBJECT_SCHEMA,
        },
      },
    });

    const recipes = parseJsonResponse<any[]>(rawText, []);
    res.json({ recipes });
  } catch (err: any) {
    console.error('Category recipe generation error:', err);
    res.status(500).json({
      error: err.message || 'Failed to generate category recipes.',
    });
  }
});

// 5. Budget-Based Recipe Generator
app.post('/api/recipes/by-budget', async (req, res) => {
  try {
    const {
      budgetDescription = 'Under $5 / ₹150 per meal',
      servings = 2,
      dietaryPreference = 'All',
      cuisine = 'All',
      allergies = '',
    } = req.body;

    const cuisineDirective =
      cuisine && cuisine !== 'All'
        ? `All 3 recipes should showcase authentic, budget-friendly ${cuisine} cuisine.`
        : `Include a mix of economical dishes from cuisines like Indian, Italian, Greek, Peruvian, Portuguese, Spanish, Japanese, Turkish, Chinese, French, and Indonesian.`;

    const prompt = `Generate 3 distinct, delicious, nutrient-dense, and highly economical recipes designed for this budget target:
Budget Target: ${budgetDescription}
Servings: ${servings} persons
Dietary Preference: ${dietaryPreference}
Cuisine Style: ${cuisine}
Allergies: ${allergies || 'None'}

- ${cuisineDirective}
- Strictly follow Dietary Preference (${dietaryPreference}).
- Include clever pantry-stretching techniques in budgetSavingHack (e.g., using beans, lentils, eggs, oats, in-season vegetables, pasta, rice).
- Provide estimated approximate costs with clear disclaimers that prices vary by region and season.
- Assign a DIFFERENT imageKeyword to each recipe from: ${IMAGE_KEYWORDS_LIST}.`;

    const rawText = await callGeminiWithFallback({
      contents: prompt,
      config: {
        systemInstruction: CHEF_SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: RECIPE_OBJECT_SCHEMA,
        },
      },
    });

    const recipes = parseJsonResponse<any[]>(rawText, []);
    res.json({ recipes });
  } catch (err: any) {
    console.error('Budget recipe generation error:', err);
    res.status(500).json({
      error: err.message || 'Failed to generate budget recipes.',
    });
  }
});

// 6. Quick Cooking Assistant / Follow-up Q&A
app.post('/api/assistant/ask', async (req, res) => {
  try {
    const { question, recipeContext } = req.body;

    if (!question || typeof question !== 'string') {
      res.status(400).json({ error: 'Question is required.' });
      return;
    }

    const prompt = `User has a cooking question:
Question: "${question}"
${recipeContext ? `Related Recipe Context: "${recipeContext}"` : ''}

Provide a concise, direct, and actionable culinary response (around 2-3 short paragraphs) in plain readable text without raw markdown asterisks.
If it's about substitutions (e.g. butter to oil), explain the exact conversion ratio and how texture will change.
If it's about making it less spicy, give practical fixes (dairy, acid, sweeteners, starches).
If it's about equipment alternatives (e.g. no oven), give step-by-step stovetop / skillet instructions.
If it's about portion scaling, explain cooking time changes and ratio adjustments.`;

    const answer = await callGeminiWithFallback({
      contents: prompt,
      config: {
        systemInstruction: CHEF_SYSTEM_INSTRUCTION,
      },
    });

    res.json({ answer: answer || 'No answer generated.' });
  } catch (err: any) {
    console.error('Cooking assistant error:', err);
    res.status(500).json({
      error: err.message || 'Failed to answer cooking question.',
    });
  }
});

// In development, hook up Vite middleware
if (process.env.NODE_ENV !== 'production') {
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });
  app.use(vite.middlewares);
} else {
  // In production, serve the built dist directory
  app.use(express.static(path.resolve(__dirname, 'dist')));
  app.get('*', (req, res) => {
    res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`ChefMate full-stack server running on http://0.0.0.0:${PORT}`);
});
