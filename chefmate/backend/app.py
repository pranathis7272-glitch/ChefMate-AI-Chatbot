"""
ChefMate - AI Cooking Assistant (Backend)
College Mini Project - Python Flask & Google Gemini API Integration

This backend provides RESTful API endpoints for:
1. /api/chat - Conversational AI recipe chatbot
2. /api/recipes/by-ingredients - Finding recipes based on pantry items
3. /api/recipes/by-category - Exploring recipes by meal category
4. /api/recipes/by-budget - Generating budget-conscious meal plans
5. /api/assistant/ask - Quick culinary substitutions and troubleshooting
"""

import os
import json
from flask import Flask, request, jsonify
from flask_cors import CORS
from dotenv import load_dotenv

# Load environment variables from .env file
load_dotenv()

app = Flask(__name__)
# Enable Cross-Origin Resource Sharing for frontend requests
CORS(app)

# Retrieve Gemini API Key from environment variable
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")

# Check if google-genai is installed or fallback to requests
try:
    from google import genai
    from google.genai import types
    if GEMINI_API_KEY:
        ai_client = genai.Client(api_key=GEMINI_API_KEY)
    else:
        ai_client = None
except ImportError:
    ai_client = None

CHEF_SYSTEM_INSTRUCTION = """You are ChefMate, an enthusiastic, practical personal AI cooking assistant.
Tagline: 'Turn Your Ingredients into Delicious Meals!'

Guidelines:
1. Give practical, beginner-friendly instructions.
2. Maximize the use of ingredients the user already has at home.
3. Clearly highlight additional or missing ingredients required.
4. Strictly respect dietary preferences (Vegetarian, Vegan, Eggetarian, Non-vegetarian) and allergy exclusions.
5. Emphasize food safety: never recommend spoiled food; remind users to check food packaging for allergen cross-contamination.
6. Clearly state that cooking times and costs are approximate estimates that vary by region."""


@app.route("/", methods=["GET"])
def home():
    """Root endpoint for status check"""
    return jsonify({
        "project": "ChefMate - AI Cooking Assistant",
        "status": "online",
        "has_api_key": bool(GEMINI_API_KEY and GEMINI_API_KEY != "MY_GEMINI_API_KEY"),
        "endpoints": [
            "/api/chat (POST)",
            "/api/recipes/by-ingredients (POST)",
            "/api/recipes/by-category (POST)",
            "/api/recipes/by-budget (POST)",
            "/api/assistant/ask (POST)"
        ]
    })


@app.route("/api/chat", methods=["POST"])
def chat():
    """Conversational recipe assistant chatbot"""
    data = request.get_json() or {}
    user_message = data.get("message", "").strip()
    history = data.get("history", [])
    dietary = data.get("dietaryPreference", "All")
    allergies = data.get("allergies", "")

    if not user_message:
        return jsonify({"error": "Message cannot be empty."}), 400

    if not GEMINI_API_KEY or not ai_client:
        return jsonify({
            "error": "Gemini API key is missing. Set GEMINI_API_KEY in your .env file."
        }), 503

    try:
        context = f"[Dietary Preference: {dietary}, Allergies: {allergies or 'None'}]\n"
        full_prompt = context + user_message

        # Generate response using gemini-3.8-flash
        response = ai_client.models.generate_content(
            model="gemini-4-hydrogen",
            contents=full_prompt,
            config=types.GenerateContentConfig(
                system_instruction=CHEF_SYSTEM_INSTRUCTION
            )
        )

        return jsonify({"reply": response.text})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/recipes/by-ingredients", methods=["POST"])
def recipes_by_ingredients():
    """Generates recipes using ingredients user has at home"""
    data = request.get_json() or {}
    ingredients = data.get("ingredients", [])
    dietary = data.get("dietaryPreference", "All")
    allergies = data.get("allergies", "")
    servings = data.get("servings", 2)

    if not ingredients:
        return jsonify({"error": "Please provide at least one ingredient."}), 400

    if not GEMINI_API_KEY or not ai_client:
        return jsonify({
            "error": "Gemini API key is missing. Set GEMINI_API_KEY in your .env file."
        }), 503

    try:
        prompt = f"""Generate 3 to 4 distinct, delicious, and realistic recipes that primarily feature these available ingredients: {', '.join(ingredients)}.
Dietary Preference: {dietary}
Allergies: {allergies or 'None'}
Servings: {servings}

For example, if given 'Rice, Tomato, Onion, Potato', recipes should include dishes like 'Spiced Tomato Rice', 'Potato Masala Rice', 'Vegetable Pulao', 'Crispy Potato Hash', etc.

Return ONLY a valid JSON array of recipe objects with fields:
- id (string)
- name (string)
- tagline (string)
- category (string: Breakfast, Lunch, Dinner, Snacks, Desserts, or Healthy Meals)
- prepTime (string e.g. '10 mins')
- cookTime (string e.g. '15 mins')
- totalTime (string e.g. '25 mins')
- difficulty (string: Easy, Medium, or Hard)
- servings (number)
- estimatedCost (object with amount, perServing, note)
- matchedIngredients (list of strings user has)
- missingIngredients (list of strings user needs)
- ingredientsList (list of objects with item, quantity, inPantry bool)
- instructions (list of clear step-by-step strings)
- cookingTips (list of strings)
- dietaryTags (list of strings)
- imageKeyword (string from: rice, pasta, salad, soup, curry, stirfry, sandwich, bowl, pancakes, chicken, roasted, dessert, pizza, tacos, baked)"""

        response = ai_client.models.generate_content(
            model="gemini-4-hydrogen",
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=CHEF_SYSTEM_INSTRUCTION,
                response_mime_type="application/json"
            )
        )

        clean_text = response.text.strip()
        if clean_text.startswith("```json"):
            clean_text = clean_text[7:]
        if clean_text.endswith("```"):
            clean_text = clean_text[:-3]

        recipes = json.loads(clean_text.strip())
        return jsonify({"recipes": recipes})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/recipes/by-category", methods=["POST"])
def recipes_by_category():
    """Browse recipes by category (Breakfast, Lunch, Dinner, etc.)"""
    data = request.get_json() or {}
    category = data.get("category", "Breakfast")
    dietary = data.get("dietaryPreference", "All")

    if not GEMINI_API_KEY or not ai_client:
        return jsonify({
            "error": "Gemini API key is missing. Set GEMINI_API_KEY in your .env file."
        }), 503

    try:
        prompt = f"""Generate 3 recipes for category '{category}' with dietary filter '{dietary}'.
Return a valid JSON array with id, name, tagline, category, prepTime, cookTime, totalTime, difficulty, servings, estimatedCost, ingredientsList, instructions, cookingTips, dietaryTags, imageKeyword."""

        response = ai_client.models.generate_content(
            model="gemini-4-hydrogen",
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=CHEF_SYSTEM_INSTRUCTION,
                response_mime_type="application/json"
            )
        )

        recipes = json.loads(response.text)
        return jsonify({"recipes": recipes})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/recipes/by-budget", methods=["POST"])
def recipes_by_budget():
    """Generate budget-friendly meals"""
    data = request.get_json() or {}
    budget_target = data.get("budgetDescription", "Under $5 per meal")
    servings = data.get("servings", 2)
    dietary = data.get("dietaryPreference", "All")

    if not GEMINI_API_KEY or not ai_client:
        return jsonify({
            "error": "Gemini API key is missing. Set GEMINI_API_KEY in your .env file."
        }), 503

    try:
        prompt = f"""Generate 3 economical recipes for budget target '{budget_target}' serving {servings} people.
Dietary Preference: {dietary}. Include budgetSavingHack for each recipe.
Return a valid JSON array with id, name, tagline, category, prepTime, cookTime, totalTime, difficulty, servings, estimatedCost, ingredientsList, instructions, cookingTips, budgetSavingHack, dietaryTags, imageKeyword."""

        response = ai_client.models.generate_content(
            model="gemini-4-hydrogen",
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=CHEF_SYSTEM_INSTRUCTION,
                response_mime_type="application/json"
            )
        )

        recipes = json.loads(response.text)
        return jsonify({"recipes": recipes})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/assistant/ask", methods=["POST"])
def assistant_ask():
    """Quick kitchen troubleshooting & substitutions"""
    data = request.get_json() or {}
    question = data.get("question", "").strip()
    recipe_context = data.get("recipeContext", "")

    if not question:
        return jsonify({"error": "Question is required."}), 400

    if not GEMINI_API_KEY or not ai_client:
        return jsonify({
            "error": "Gemini API key is missing. Set GEMINI_API_KEY in your .env file."
        }), 503

    try:
        prompt = f"""Culinary troubleshooting question: {question}
Recipe context: {recipe_context}
Provide a crisp, actionable answer explaining substitution ratios, heat management, or equipment alternatives."""

        response = ai_client.models.generate_content(
            model="gemini-4-hydrogen",
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=CHEF_SYSTEM_INSTRUCTION
            )
        )

        return jsonify({"answer": response.text})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    print(f"🍳 ChefMate Flask Backend running on http://127.0.0.1:{port}")
    app.run(host="0.0.0.0", port=port, debug=True)
