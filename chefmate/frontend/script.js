/**
 * ChefMate - Frontend Application Script
 * Connects to Python Flask backend or runs in standalone mode with localStorage
 */

const API_BASE = window.location.port === '3000' ? '' : 'http://127.0.0.1:5000';

// Global State
let currentTab = 'home';
let userIngredients = ['Rice', 'Tomato', 'Onion', 'Potato'];
let savedFavourites = JSON.parse(localStorage.getItem('chefmate_favourites') || '[]');
let currentRecipes = [];

// Common Pantry Staples
const STAPLES = [
  'Rice', 'Tomato', 'Onion', 'Potato', 'Garlic', 'Eggs', 'Bread', 'Pasta', 'Milk', 'Cheese', 'Chicken', 'Chickpeas', 'Lemon', 'Butter', 'Oil'
];

// Sample Curated Starter Recipes
const STARTER_RECIPES = [
  {
    id: 'starter-1',
    name: 'Spiced Tomato & Onion Rice',
    tagline: 'Fragrant seasoned rice tossed with ripe tomatoes, caramelized onions, and cumin.',
    category: 'Lunch',
    prepTime: '10 mins',
    cookTime: '15 mins',
    totalTime: '25 mins',
    difficulty: 'Easy',
    servings: 2,
    estimatedCost: { amount: '$2.40 (~₹80)', perServing: '$1.20 (~₹40)' },
    matchedIngredients: ['Rice', 'Tomato', 'Onion', 'Oil'],
    missingIngredients: ['Cumin Seeds', 'Coriander'],
    ingredientsList: [
      { item: 'Rice (cooked or raw)', quantity: '2 cups', inPantry: true },
      { item: 'Ripe tomatoes (chopped)', quantity: '3 medium', inPantry: true },
      { item: 'Yellow onion (sliced)', quantity: '1 large', inPantry: true },
      { item: 'Cooking oil or butter', quantity: '2 tbsp', inPantry: true },
      { item: 'Salt & chili powder', quantity: 'to taste', inPantry: true },
      { item: 'Cumin seeds', quantity: '1/2 tsp', inPantry: false }
    ],
    instructions: [
      'Heat oil in a wide pan over medium flame. Add cumin seeds and let them sizzle.',
      'Add sliced onions and sauté for 4-5 minutes until golden brown.',
      'Add chopped tomatoes, salt, and spices. Cook for 6-8 minutes until tomatoes become soft and fragrant.',
      'Gently fold in the cooked rice until every grain is coated with the savory tomato masala.',
      'Cover with lid on low heat for 2 minutes to steam through. Serve warm!'
    ],
    cookingTips: [
      'Day-old chilled rice produces firmer grains that do not get mushy.',
      'A dash of lemon juice at the end elevates the acidity and freshness.'
    ],
    dietaryTags: ['Vegetarian', 'Vegan', 'Gluten-Free'],
    imageUrl: 'https://images.unsplash.com/photo-1516714435131-44d6b64dc6a2?auto=format&fit=crop&w=800&q=80'
  },
  {
    id: 'starter-2',
    name: 'Crispy Garlic Potato & Onion Hash',
    tagline: 'Golden pan-crisped potatoes with caramelized onions and aromatic garlic.',
    category: 'Breakfast',
    prepTime: '10 mins',
    cookTime: '20 mins',
    totalTime: '30 mins',
    difficulty: 'Easy',
    servings: 2,
    estimatedCost: { amount: '$2.80 (~₹90)', perServing: '$1.40 (~₹45)' },
    matchedIngredients: ['Potato', 'Onion', 'Garlic'],
    missingIngredients: ['Cooking Oil', 'Salt & Pepper'],
    ingredientsList: [
      { item: 'Potatoes (diced small)', quantity: '3 medium', inPantry: true },
      { item: 'Yellow onion (sliced thin)', quantity: '1 large', inPantry: true },
      { item: 'Garlic (minced)', quantity: '3 cloves', inPantry: true },
      { item: 'Cooking oil', quantity: '2 tbsp', inPantry: false },
      { item: 'Salt & crushed black pepper', quantity: 'to taste', inPantry: false }
    ],
    instructions: [
      'Microwave or parboil diced potatoes for 3 minutes for faster pan-frying.',
      'Heat oil in a skillet over medium-high heat. Add potatoes and sear for 5 mins undisturbed until crispy.',
      'Slide in sliced onions and minced garlic. Sauté on medium flame until onions caramelize and potatoes are tender.',
      'Season with salt, pepper, and fresh herbs. Serve hot!'
    ],
    cookingTips: ['Pat potatoes dry before pan-frying for maximum crispiness.'],
    dietaryTags: ['Vegetarian', 'Vegan', 'Gluten-Free'],
    imageUrl: 'https://images.unsplash.com/photo-1518492104633-130d0cc84637?auto=format&fit=crop&w=800&q=80'
  },
  {
    id: 'starter-3',
    name: 'One-Pot Rustic Tomato Garlic Pasta',
    tagline: 'Silky 15-minute pasta with sweet ripe tomatoes, olive oil, and garlic.',
    category: 'Dinner',
    prepTime: '5 mins',
    cookTime: '15 mins',
    totalTime: '20 mins',
    difficulty: 'Easy',
    servings: 2,
    estimatedCost: { amount: '$3.50 (~₹120)', perServing: '$1.75 (~₹60)' },
    matchedIngredients: ['Pasta', 'Tomatoes', 'Garlic'],
    missingIngredients: ['Olive Oil', 'Chili Flakes'],
    ingredientsList: [
      { item: 'Penne or Spaghetti', quantity: '200g', inPantry: true },
      { item: 'Ripe tomatoes (crushed)', quantity: '4 medium', inPantry: true },
      { item: 'Garlic (sliced)', quantity: '4 cloves', inPantry: true },
      { item: 'Olive oil', quantity: '2 tbsp', inPantry: false },
      { item: 'Chili flakes & salt', quantity: 'to taste', inPantry: false }
    ],
    instructions: [
      'Boil pasta in salted water until 1 minute before al dente; reserve 1/3 cup pasta water.',
      'In a wide pan, gently heat olive oil and cook garlic until light golden.',
      'Add crushed tomatoes and simmer for 8 minutes into a rich sauce.',
      'Toss pasta into sauce with reserved pasta water for a glossy restaurant coating.'
    ],
    cookingTips: ['Always save starchy pasta water to bind your sauce!'],
    dietaryTags: ['Vegetarian', 'Vegan'],
    imageUrl: 'https://images.unsplash.com/photo-1551183053-bf91a1d81141?auto=format&fit=crop&w=800&q=80'
  }
];

// Initialize on page load
document.addEventListener('DOMContentLoaded', () => {
  renderStaples();
  syncInputWithIngredients();
  renderIngredientChips();
  renderPopularRecipes();
  updateFavCount();
  loadCategory('Breakfast');
});

// Tab Navigation
function switchTab(tabId) {
  currentTab = tabId;
  document.querySelectorAll('.tab-pane').forEach(el => el.classList.remove('active'));
  document.querySelectorAll('.nav-link').forEach(el => el.classList.remove('active'));

  const activePane = document.getElementById(`tab-${tabId}`);
  if (activePane) activePane.classList.add('active');

  const navLink = document.querySelector(`a[href="#${tabId}"]`);
  if (navLink) navLink.classList.add('active');

  if (tabId === 'favourites') {
    renderFavourites();
  }
}

function syncInputWithIngredients() {
  const input = document.getElementById('ingredientInput');
  if (input) input.value = userIngredients.join(', ');
}

function handleFinderInputKey(e) {
  if (e.key === 'Enter') {
    e.preventDefault();
    handleFindRecipes();
  }
}

function clearAllIngredients() {
  userIngredients = [];
  syncInputWithIngredients();
  renderIngredientChips();
}

function openStarterRecipe() {
  openRecipeModal('starter-1');
}

// Staples & Ingredients Rendering
function renderStaples() {
  const container = document.getElementById('staplesChips');
  if (!container) return;
  container.innerHTML = STAPLES.map(s => 
    `<button type="button" onclick="toggleStaple('${s}')">+ ${s}</button>`
  ).join('');
}

function toggleStaple(name) {
  const clean = name.trim();
  const idx = userIngredients.findIndex(i => i.toLowerCase() === clean.toLowerCase());
  if (idx >= 0) {
    userIngredients.splice(idx, 1);
  } else {
    userIngredients.push(clean);
  }
  syncInputWithIngredients();
  renderIngredientChips();
}

function renderIngredientChips() {
  const container = document.getElementById('ingredientChips');
  if (!container) return;
  if (userIngredients.length === 0) {
    container.innerHTML = '<span style="color:#888; font-size:0.85rem;">No ingredients added yet. Type above (e.g. Rice, Tomato, Onion, Potato) or click quick staples!</span>';
    return;
  }
  container.innerHTML = userIngredients.map((item, idx) => `
    <span class="ingredient-chip">
      ${item}
      <span class="chip-remove" onclick="removeIngredient(${idx})">&times;</span>
    </span>
  `).join('');
}

function removeIngredient(index) {
  userIngredients.splice(index, 1);
  syncInputWithIngredients();
  renderIngredientChips();
}

function quickFill(ingredients) {
  userIngredients = [...ingredients];
  syncInputWithIngredients();
  renderIngredientChips();
  switchTab('find');
}

function handleQuickSearch(e) {
  if (e.key === 'Enter') {
    searchFromHero();
  }
}

function searchFromHero() {
  const input = document.getElementById('quickIngredientInput');
  if (input && input.value) {
    const items = input.value.split(',').map(s => s.trim()).filter(Boolean);
    if (items.length > 0) {
      userIngredients = items;
      syncInputWithIngredients();
      renderIngredientChips();
    }
  }
  switchTab('find');
}

// Recipe Card HTML Generator
function createRecipeCard(recipe) {
  const isFav = savedFavourites.some(f => f.id === recipe.id);
  
  // Ingredients list preview
  const ingPreview = recipe.ingredientsList && recipe.ingredientsList.length > 0
    ? recipe.ingredientsList.slice(0, 4).map(i => i.item).join(', ')
    : (recipe.matchedIngredients?.slice(0, 4).join(', ') || 'Fresh ingredients');

  return `
    <div class="recipe-card" onclick="openRecipeModal('${recipe.id}')">
      <div class="recipe-img-wrap">
        <img src="${recipe.imageUrl || 'https://images.unsplash.com/photo-1498837167922-ddd27525d352?auto=format&fit=crop&w=800&q=80'}" alt="${recipe.name}">
        <button class="recipe-fav-btn" onclick="event.stopPropagation(); toggleFavourite('${recipe.id}')" title="Save to favourites">
          ${isFav ? '❤️' : '🤍'}
        </button>
      </div>
      <div class="recipe-content">
        <div class="recipe-meta-row">
          <span class="badge-tag">${recipe.category || 'Meal'}</span>
          <span class="badge-tag">${recipe.difficulty || 'Easy'}</span>
        </div>
        <h4 class="recipe-name">${recipe.name}</h4>
        <p class="recipe-tagline">${recipe.tagline || ''}</p>
        
        <div style="font-size: 0.8rem; color: #555; margin-bottom: 0.75rem; border-top: 1px solid var(--border-color); padding-top: 0.5rem;">
          <strong style="color: var(--text-dark);">Ingredients:</strong> ${ingPreview}
        </div>

        <div class="recipe-specs">
          <span>⏱️ Prep: <strong>${recipe.prepTime || '10m'}</strong></span>
          <span>🍳 Cook: <strong>${recipe.cookTime || '20m'}</strong></span>
          <span>👥 <strong>${recipe.servings || 2} serv</strong></span>
        </div>
        <div class="recipe-footer">
          <span class="cost-tag">${recipe.difficulty || 'Easy'}</span>
          <button class="btn btn-primary" onclick="event.stopPropagation(); openRecipeModal('${recipe.id}')">View Recipe</button>
        </div>
      </div>
    </div>
  `;
}

// Popular Recipes
function renderPopularRecipes() {
  const container = document.getElementById('popularGrid');
  if (!container) return;
  currentRecipes = [...STARTER_RECIPES];
  container.innerHTML = STARTER_RECIPES.map(createRecipeCard).join('');
}

// Category Loader
async function loadCategory(categoryName, btn) {
  if (btn) {
    document.querySelectorAll('.cat-pill').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
  }

  const container = document.getElementById('categoryResults');
  if (!container) return;

  const localMatch = STARTER_RECIPES.filter(r => r.category.toLowerCase() === categoryName.toLowerCase());
  if (localMatch.length > 0) {
    container.innerHTML = localMatch.map(createRecipeCard).join('');
  } else {
    container.innerHTML = `<div style="grid-column: 1/-1; text-align: center; padding: 2rem;">
      <p>Click below to generate fresh recipes for <strong>${categoryName}</strong> with AI!</p>
      <button class="btn btn-primary" style="margin-top: 1rem;" onclick="fetchCategoryFromAI('${categoryName}')">✨ Generate AI ${categoryName} Dishes</button>
    </div>`;
  }
}

async function fetchCategoryFromAI(categoryName) {
  const container = document.getElementById('categoryResults');
  container.innerHTML = '<div style="grid-column: 1/-1; text-align: center; padding: 2rem;">Cooking up ideas with AI... 🍳</div>';

  try {
    const res = await fetch(`${API_BASE}/api/recipes/by-category`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category: categoryName, dietaryPreference: 'All' })
    });
    const data = await res.json();
    if (data.recipes && data.recipes.length > 0) {
      data.recipes.forEach(r => {
        r.imageUrl = `https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=800&q=80`;
        currentRecipes.push(r);
      });
      container.innerHTML = data.recipes.map(createRecipeCard).join('');
    } else {
      container.innerHTML = `<p style="grid-column: 1/-1; text-align:center;">Could not generate category recipes: ${data.error || 'Unknown error'}</p>`;
    }
  } catch (err) {
    container.innerHTML = `<p style="grid-column: 1/-1; text-align:center; color: #E76F51;">AI service unavailable (${err.message}). Showing curated dishes.</p>`;
    container.innerHTML += STARTER_RECIPES.map(createRecipeCard).join('');
  }
}

// Generate Recipes by Ingredients
async function handleFindRecipes() {
  const input = document.getElementById('ingredientInput');
  const valMsg = document.getElementById('finderValidationMsg');
  const loading = document.getElementById('finderLoading');
  const errorBox = document.getElementById('finderError');
  const errorText = document.getElementById('finderErrorText');
  const resultsWrapper = document.getElementById('finderResultsWrapper');
  const resultsContainer = document.getElementById('finderResults');
  const btn = document.getElementById('findRecipesBtn');

  // Parse ingredients
  let items = input && input.value ? input.value.split(',').map(s => s.trim()).filter(Boolean) : userIngredients;
  if (items.length === 0) {
    if (valMsg) {
      valMsg.innerText = 'Please enter at least one ingredient (e.g. Rice, Tomato, Onion, Potato) to find recipes.';
      valMsg.style.display = 'block';
    }
    if (resultsWrapper) resultsWrapper.style.display = 'none';
    return;
  }

  if (valMsg) valMsg.style.display = 'none';
  if (errorBox) errorBox.style.display = 'none';
  if (resultsWrapper) resultsWrapper.style.display = 'none';
  if (loading) loading.style.display = 'block';
  btn.disabled = true;

  userIngredients = items;
  renderIngredientChips();

  const dietary = document.getElementById('finderDietary') ? document.getElementById('finderDietary').value : 'All';
  const allergies = document.getElementById('finderAllergies') ? document.getElementById('finderAllergies').value : '';
  const servings = document.getElementById('finderServings') ? parseInt(document.getElementById('finderServings').value, 10) : 2;

  try {
    const res = await fetch(`${API_BASE}/api/recipes/by-ingredients`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ingredients: items,
        dietaryPreference: dietary,
        allergies: allergies,
        servings: servings
      })
    });

    const data = await res.json();
    if (loading) loading.style.display = 'none';

    if (!res.ok) {
      throw new Error(data.error || 'The AI recipe generator is currently unavailable. Please try again in a few moments.');
    }

    if (data.recipes && Array.isArray(data.recipes) && data.recipes.length > 0) {
      data.recipes.forEach((r, idx) => {
        r.id = r.id || `gen-${Date.now()}-${idx}`;
        r.imageUrl = r.imageUrl || `https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=800&q=80`;
        currentRecipes.push(r);
      });
      resultsContainer.innerHTML = data.recipes.map(createRecipeCard).join('');
      resultsWrapper.style.display = 'block';
      const sub = document.getElementById('resultsSubtext');
      if (sub) sub.innerText = `Recipes generated for: ${items.join(', ')}`;
    } else {
      throw new Error('No recipes found for the specified ingredients. Please try adding more staple items.');
    }
  } catch (err) {
    if (loading) loading.style.display = 'none';
    if (errorBox && errorText) {
      errorText.innerText = err.message || 'The AI service is currently unavailable. Please try again.';
      errorBox.style.display = 'block';
    }
  } finally {
    btn.disabled = false;
  }
}

// Chatbot Functionality
async function sendChatMessage() {
  const input = document.getElementById('chatInput');
  const text = input.value.trim();
  if (!text) return;

  input.value = '';
  appendMessage('user', text);

  const dietary = document.getElementById('chatDietary').value;
  const sendBtn = document.getElementById('chatSendBtn');
  sendBtn.disabled = true;

  try {
    const res = await fetch(`${API_BASE}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: text,
        dietaryPreference: dietary
      })
    });

    const data = await res.json();
    if (data.reply) {
      appendMessage('chef', data.reply);
    } else {
      appendMessage('chef', `⚠️ ${data.error || 'Failed to get answer. The AI service is currently unavailable.'}`);
    }
  } catch (err) {
    appendMessage('chef', `⚠️ Could not reach server (${err.message}). Ensure the backend is running.`);
  } finally {
    sendBtn.disabled = false;
  }
}

function sendQuickPrompt(promptText) {
  const input = document.getElementById('chatInput');
  input.value = promptText;
  sendChatMessage();
}

function handleChatEnter(e) {
  if (e.key === 'Enter') {
    e.preventDefault();
    sendChatMessage();
  }
}

function appendMessage(sender, text) {
  const container = document.getElementById('chatMessages');
  const msgDiv = document.createElement('div');
  msgDiv.className = `message ${sender}-message`;
  
  const formattedText = text.replace(/\n/g, '<br>').replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
  msgDiv.innerHTML = `<div class="bubble">${formattedText}</div>`;
  container.appendChild(msgDiv);
  container.scrollTop = container.scrollHeight;
}

// Favourites & LocalStorage
function toggleFavourite(recipeId) {
  const recipe = currentRecipes.find(r => r.id === recipeId) || STARTER_RECIPES.find(r => r.id === recipeId);
  if (!recipe) return;

  const index = savedFavourites.findIndex(f => f.id === recipeId);
  if (index >= 0) {
    savedFavourites.splice(index, 1);
  } else {
    savedFavourites.push(recipe);
  }

  localStorage.setItem('chefmate_favourites', JSON.stringify(savedFavourites));
  updateFavCount();

  if (currentTab === 'favourites') {
    renderFavourites();
  } else if (currentTab === 'home') {
    renderPopularRecipes();
  }
}

function updateFavCount() {
  const countEl = document.getElementById('favCount');
  if (countEl) countEl.innerText = savedFavourites.length;
}

function renderFavourites() {
  const container = document.getElementById('favouritesGrid');
  if (!container) return;
  if (savedFavourites.length === 0) {
    container.innerHTML = `<div style="grid-column: 1/-1; text-align: center; padding: 3rem;">
      <h3>No favourite recipes saved yet ❤️</h3>
      <p style="color: #647067; margin-top: 0.5rem;">Click the heart icon on any recipe to save it here for quick offline reference!</p>
      <button class="btn btn-primary" style="margin-top: 1rem;" onclick="switchTab('home')">Explore Recipes</button>
    </div>`;
    return;
  }
  container.innerHTML = savedFavourites.map(createRecipeCard).join('');
}

// Recipe Details Modal
function openRecipeModal(recipeId) {
  const recipe = currentRecipes.find(r => r.id === recipeId) || 
                 savedFavourites.find(r => r.id === recipeId) || 
                 STARTER_RECIPES.find(r => r.id === recipeId);
  if (!recipe) return;

  const modal = document.getElementById('recipeModal');
  const modalBody = document.getElementById('modalBody');

  const ingredientsHTML = (recipe.ingredientsList || []).map(ing => `
    <li style="margin-bottom: 0.35rem;">
      <label style="cursor: pointer;">
        <input type="checkbox" style="margin-right: 0.5rem;">
        <strong>${ing.quantity}</strong> ${ing.item}
        ${ing.inPantry ? '<span class="badge-tag" style="margin-left: 0.5rem;">In Pantry</span>' : '<span style="color:#E76F51; font-size:0.75rem; margin-left: 0.5rem;">Additional</span>'}
      </label>
    </li>
  `).join('');

  const instructionsHTML = (recipe.instructions || []).map(step => `
    <li>${step}</li>
  `).join('');

  const tipsHTML = (recipe.cookingTips || []).map(tip => `
    <div class="tips-box">💡 <strong>Chef Tip:</strong> ${tip}</div>
  `).join('');

  modalBody.innerHTML = `
    <img src="${recipe.imageUrl || 'https://images.unsplash.com/photo-1498837167922-ddd27525d352?auto=format&fit=crop&w=800&q=80'}" class="modal-img" alt="${recipe.name}">
    <h2 class="modal-title">${recipe.name}</h2>
    <p style="color:#647067; margin-bottom: 1rem;">${recipe.tagline || ''}</p>

    <div class="recipe-specs" style="margin-bottom: 1.5rem;">
      <span>Prep Time: <strong>${recipe.prepTime || '10m'}</strong></span>
      <span>Cooking Time: <strong>${recipe.cookTime || '20m'}</strong></span>
      <span>Servings: <strong>${recipe.servings || 2}</strong></span>
      <span>Difficulty: <strong>${recipe.difficulty || 'Easy'}</strong></span>
    </div>

    <h3 class="modal-section-title">Complete Ingredients List</h3>
    <ul style="list-style: none; padding-left: 0; margin-bottom: 1.5rem;">
      ${ingredientsHTML}
    </ul>

    <h3 class="modal-section-title">Step-by-Step Cooking Instructions</h3>
    <ol class="instructions-list">
      ${instructionsHTML}
    </ol>

    ${tipsHTML}

    <div style="margin-top: 1.5rem; display: flex; gap: 0.75rem;">
      <button class="btn btn-accent" onclick="askChefAboutRecipe('${recipe.name}')">Ask Chef About This Recipe</button>
      <button class="btn btn-outline" onclick="window.print()">🖨️ Print Recipe</button>
    </div>
  `;

  modal.classList.add('open');
}

function closeModal() {
  document.getElementById('recipeModal').classList.remove('open');
}

function askChefAboutRecipe(recipeName) {
  closeModal();
  switchTab('chat');
  const input = document.getElementById('chatInput');
  input.value = `I have a question about ${recipeName}: Can I replace butter with oil or make it less spicy?`;
  input.focus();
}

window.onclick = function(event) {
  const modal = document.getElementById('recipeModal');
  if (event.target === modal) {
    closeModal();
  }
};
