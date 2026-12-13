#!/usr/bin/env python3
"""Sample vendors, dish details and the extra Jain dishes. All made up.

generate_data.py reads this, then writes it into docs/js/seed-data.js and supabase/update-3.sql.
A real vendor enters their own ingredients and protein figures in the app.
"""

# id, name, kind, about, area, kitchen, hygiene, daily limit
VENDORS = [
    ("v-amma", "Amma's Tiffin Box", "home cook", "South and North Indian home cooking, packed in tiffins.",
     "Earlsdon", "vegetarian", 5, 40),
    ("v-shuddh", "Shuddh Rasoi", "home cook", "A Jain-friendly kitchen: no onion or garlic in the Jain dishes.",
     "Foleshill", "vegetarian", 5, 30),
    ("v-green", "Green Fork Café", "café", "A vegetarian café cooking Mediterranean, Italian and Mexican lunches.",
     "City centre", "vegetarian", 4, 50),
    ("v-wok", "Lotus Wok Kitchen", "caterer", "Wok and curry dishes. Meat-free food has its own pans and prep area.",
     "Cheylesmore", "separate", 4, 35),
]

# dish id: vendor, protein (g, serves 1), jain, no onion or garlic, ingredients
DETAILS = {
    "m-dal": ("v-amma", 18, False, False, "Toor dal, basmati rice, onion, tomato, garlic, cumin, mustard seeds, turmeric, rapeseed oil, salt"),
    "m-rajma": ("v-amma", 17, False, False, "Kidney beans, basmati rice, onion, tomato, ginger, garlic, spices, rapeseed oil, salt"),
    "m-chole": ("v-amma", 16, False, False, "Chickpeas, whole-wheat roti, onion, tomato, ginger, garlic, spices, rapeseed oil, salt"),
    "m-aloo": ("v-amma", 14, False, False, "Potato, cauliflower, toor dal, whole-wheat roti, onion, garlic, mustard seeds, spices, rapeseed oil"),
    "m-sambar": ("v-amma", 13, False, False, "Toor dal, rice, onion, carrot, green beans, coconut, tamarind, mustard seeds, sambar spices"),
    "m-kadhi": ("v-amma", 12, False, False, "Yoghurt, gram flour, rice, onion, mustard seeds, curry leaves, spices, salt"),
    "m-curdrice": ("v-amma", 11, False, True, "Rice, yoghurt, milk, mustard seeds, curry leaves, green chilli, salt"),
    "m-khichdi": ("v-shuddh", 15, False, False, "Rice, moong dal, onion, ghee, cumin, turmeric, salt"),
    "m-paneer": ("v-shuddh", 24, False, False, "Paneer, spinach, whole-wheat roti, onion, garlic, tomato, spices, rapeseed oil"),
    "m-arrabbiata": ("v-green", 13, False, False, "Durum wheat penne, tomato, peppers, garlic, chilli, olive oil, basil, salt"),
    "m-pesto": ("v-green", 19, False, False, "Durum wheat pasta, basil, pine nuts, vegetarian hard cheese, garlic, courgette, tomato, olive oil"),
    "m-burrito": ("v-green", 18, False, False, "Black beans, rice, sweetcorn, avocado, tomato, onion, lime, coriander, spices"),
    "m-quesadilla": ("v-green", 21, False, False, "Wheat tortilla, cheddar made with vegetarian rennet, peppers, onion, spices"),
    "m-falafel": ("v-green", 19, False, False, "Chickpeas, herbs, onion, garlic, tahini, rice, cucumber, tomato, lemon, olive oil"),
    "m-halloumi": ("v-green", 23, False, False, "Halloumi made with vegetarian rennet, wheat couscous, cucumber, olives, lemon, olive oil"),
    "m-noodles": ("v-wok", 14, False, False, "Wheat noodles, cabbage, carrot, peppers, spring onion, garlic, soy sauce, sesame oil"),
    "m-tofu": ("v-wok", 20, False, False, "Tofu, rice, peas, spring onion, garlic, soy sauce, sesame oil"),
    "m-green": ("v-wok", 17, False, False, "Coconut milk, tofu, aubergine, green beans, green chilli, lemongrass, garlic, basil, soy sauce"),
    "b-dal": ("v-amma", 17, False, False, None),
    "b-khichdi": ("v-amma", 14, False, False, None),
    "b-paneer": ("v-shuddh", 22, False, False, None),
    "b-pasta": ("v-green", 12, False, False, None),
    "b-tacos": ("v-green", 16, False, False, None),
    "b-stirfry": ("v-wok", 19, False, False, None),
}

# new Jain dishes: id, name, cuisine, diet, price, icon, allergens, description, vendor, protein, ingredients
EXTRA = [
    ("m-jain-dal", "Jain moong dal & rice", "Indian", "vegan", 500, "🍛", [],
     "Yellow moong dal with tomato and cumin. No onion, garlic or root vegetables.", "v-shuddh", 16,
     "Moong dal, basmati rice, tomato, green chilli, cumin, turmeric, rapeseed oil, coriander, salt"),
    ("m-jain-paneer", "Jain paneer capsicum & roti", "Indian", "vegetarian", 620, "🫑", ["gluten", "milk"],
     "Paneer and peppers in a tomato gravy with two rotis.", "v-shuddh", 23,
     "Paneer, capsicum, tomato, whole-wheat roti, cumin, coriander, turmeric, rapeseed oil, salt"),
    ("m-jain-pulao", "Jain pea pulao & raita", "Indian", "vegetarian", 540, "🍚", ["milk"],
     "Fragrant rice with peas and a cucumber raita.", "v-shuddh", 13,
     "Basmati rice, peas, tomato, whole spices, ghee, yoghurt, cucumber, salt"),
]


# More dishes: id, name, cuisine, diet, price, icon, allergens, description, vendor, protein,
# Jain, no onion or garlic, ingredients. Boxes (ids starting "b-") also carry a method and minutes.
MORE = [
    ("m-dosa", "Masala dosa", "Indian", "vegan", 560, "🥞", ["mustard"], "A crisp dosa filled with spiced potato, with coconut chutney.",
     "v-amma", 11, False, False, "Rice and urad dal batter, potato, onion, mustard seeds, curry leaves, turmeric, rapeseed oil, coconut, green chilli, salt"),
    ("m-biryani", "Vegetable biryani & raita", "Indian", "vegetarian", 620, "🍛", ["milk"], "Layered spiced rice with vegetables and a cool raita.",
     "v-amma", 14, False, False, "Basmati rice, carrot, peas, cauliflower, onion, ginger, garlic, biryani spices, ghee, yoghurt, cucumber, salt"),
    ("m-idli", "Idli sambar", "Indian", "vegan", 450, "🍘", ["mustard"], "Soft steamed idlis with sambar and coconut chutney.",
     "v-amma", 13, False, False, "Rice and urad dal, toor dal, carrot, onion, tamarind, mustard seeds, sambar spices, coconut, green chilli, salt"),
    ("m-pavbhaji", "Pav bhaji", "Indian", "vegetarian", 540, "🍞", ["gluten", "milk"], "Buttery mashed vegetable curry with toasted rolls.",
     "v-amma", 13, False, False, "Wheat bread rolls, potato, cauliflower, peas, tomato, onion, garlic, butter, pav bhaji spices, lemon, salt"),
    ("m-dhokla", "Dhokla & green chutney", "Indian", "vegetarian", 430, "🍰", ["milk", "mustard"], "Light steamed gram-flour squares, a filling snack lunch.",
     "v-shuddh", 12, True, True, "Gram flour, yoghurt, lemon, mustard seeds, green chilli, coriander, sugar, rapeseed oil, salt"),
    ("m-upma", "Vegetable upma", "Indian", "vegan", 420, "🥣", ["gluten", "mustard", "peanuts"], "Warm semolina with peas and peanuts.",
     "v-shuddh", 10, True, True, "Wheat semolina, peas, tomato, peanuts, mustard seeds, curry leaves, green chilli, rapeseed oil, salt"),
    ("m-thepla", "Methi thepla & yoghurt", "Indian", "vegetarian", 470, "🫓", ["gluten", "milk"], "Gujarati fenugreek flatbreads with yoghurt.",
     "v-shuddh", 12, True, True, "Whole-wheat flour, fenugreek leaves, yoghurt, cumin, turmeric, green chilli, rapeseed oil, salt"),
    ("m-risotto", "Mushroom risotto", "Italian", "vegetarian", 610, "🍄", ["celery", "milk"], "Creamy arborio rice with mushrooms.",
     "v-green", 14, False, False, "Arborio rice, mushrooms, onion, garlic, vegetable stock with celery, butter, vegetarian hard cheese, parsley"),
    ("m-lasagne", "Vegetable lasagne", "Italian", "vegetarian", 630, "🍝", ["gluten", "milk"], "Layers of roast vegetables, tomato and white sauce.",
     "v-green", 22, False, False, "Wheat pasta, tomato, courgette, spinach, onion, garlic, milk, wheat flour, butter, mozzarella with vegetarian rennet"),
    ("m-shawarma", "Chickpea shawarma wrap", "Mediterranean", "vegan", 520, "🌯", ["gluten", "sesame"], "Spiced chickpeas, crunchy salad and tahini in a flatbread.",
     "v-green", 18, False, False, "Wheat flatbread, chickpeas, red cabbage, cucumber, tomato, tahini, garlic, lemon, shawarma spices, olive oil"),
    ("m-soup", "Lentil soup & sourdough", "Mediterranean", "vegan", 420, "🍲", ["celery", "gluten"], "A hearty budget lunch.",
     "v-green", 17, False, False, "Red lentils, carrot, celery, onion, garlic, cumin, vegetable stock, wheat sourdough, olive oil, salt"),
    ("m-padthai", "Tofu pad thai", "Thai", "vegan", 620, "🍜", ["peanuts", "soya"], "Rice noodles with tofu, peanuts and lime.",
     "v-wok", 21, False, False, "Rice noodles, tofu, beansprouts, spring onion, garlic, tamarind, soy sauce, peanuts, lime, chilli, rapeseed oil"),
    ("m-manchurian", "Veg manchurian & fried rice", "Chinese", "vegan", 580, "🥡", ["gluten", "soya"], "Indo-Chinese vegetable dumplings in a chilli soy sauce.",
     "v-wok", 12, False, False, "Cabbage, carrot, wheat flour, cornflour, rice, spring onion, garlic, ginger, soy sauce, chilli, rapeseed oil"),
    ("m-katsu", "Katsu tofu curry", "Japanese", "vegan", 630, "🍱", ["gluten", "soya"], "Crisp tofu cutlet with a mild curry sauce and rice.",
     "v-wok", 22, False, False, "Tofu, wheat breadcrumbs, rice, onion, carrot, garlic, wheat flour, curry powder, soy sauce, rapeseed oil"),
    ("m-ramen", "Miso mushroom ramen", "Japanese", "vegan", 610, "🍜", ["gluten", "sesame", "soya"], "Noodles in a miso broth with mushrooms and greens.",
     "v-wok", 18, False, False, "Wheat noodles, soya miso, mushrooms, pak choi, sweetcorn, spring onion, garlic, ginger, sesame oil"),
    ("m-bibimbap", "Tofu bibimbap", "Korean", "vegan", 640, "🍚", ["gluten", "sesame", "soya"], "Rice bowl with tofu, vegetables and gochujang.",
     "v-wok", 22, False, False, "Rice, tofu, spinach, carrot, courgette, beansprouts, gochujang with wheat, soy sauce, sesame oil, garlic"),
    ("b-dosa", "Dosa night kit", "Indian", "vegan", 520, "📦", ["mustard"], "Batter and filling to make your own masala dosas.",
     "v-amma", 12, False, False, "Rice and urad dal batter, potatoes, onion, spice pouch with mustard seeds, coconut chutney mix",
     "Boil and mash the potatoes, then fry with the spice pouch and onion. Spread batter thinly on a hot pan, cook until crisp, fill and fold.", 30),
    ("b-ramen", "Miso ramen kit", "Japanese", "vegan", 560, "📦", ["gluten", "sesame", "soya"], "Broth paste, noodles and toppings.",
     "v-wok", 16, False, False, "Wheat noodles, soya miso paste, mushrooms, pak choi, spring onion, sesame oil, garlic, ginger",
     "Simmer the miso paste in water with garlic and ginger. Cook the noodles, soften the mushrooms and greens, then assemble.", 20),
]
