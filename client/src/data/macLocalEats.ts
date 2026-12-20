import { LocalEats } from "@shared/schema";

// Local restaurant recommendations near each MAC school.
// Every place is a real, open business near campus. Addresses and websites come
// from the business's own site or its listing. Places do not show ratings.
export const macLocalEats: LocalEats[] = [
  // Akron
  {
    id: "luigis-akron",
    schoolId: "akron",
    name: "Luigi's Restaurant",
    cuisine: "Italian",
    description: "A beloved Akron institution since 1949, Luigi's is famous for its pizza and Italian dishes. The casual, no-frills atmosphere and reasonable prices make it a favorite among students.",
    address: "105 N Main St, Akron, OH 44308",
    websiteUrl: "https://www.luigisrestaurant.com/",
    distanceFromCampus: "0.8 miles",
    priceRange: "$$"
  },
  {
    id: "diamond-deli-akron",
    schoolId: "akron",
    name: "Diamond Deli",
    cuisine: "Deli/Sandwiches",
    description: "Known for its oversized sandwiches named after Akron landmarks, Diamond Deli offers fresh ingredients and friendly service. Their homemade soups and sides complement their signature sandwiches perfectly.",
    address: "378 S Main St, Akron, OH 44311",
    distanceFromCampus: "0.5 miles",
    priceRange: "$"
  },
  {
    id: "nervous-dog-akron",
    schoolId: "akron",
    name: "Nervous Dog Coffee Bar",
    cuisine: "Coffee/Cafe",
    description: "Popular study spot for Akron students with great coffee, sandwiches, and baked goods. The relaxed atmosphere makes it ideal for hitting the books or casual meetups.",
    address: "1530 W Market St, Akron, OH 44313",
    websiteUrl: "https://nervousdog.com/",
    distanceFromCampus: "1.2 miles",
    priceRange: "$"
  },
  {
    id: "lockview-akron",
    schoolId: "akron",
    name: "The Lockview",
    cuisine: "American",
    description: "Known for their gourmet grilled cheese sandwiches and extensive craft beer selection. The rooftop patio offers great views of downtown Akron.",
    address: "207 S Main St, Akron, OH 44308",
    websiteUrl: "http://www.thelockview.com/",
    distanceFromCampus: "0.6 miles",
    priceRange: "$$"
  },
  {
    id: "swensons-akron",
    schoolId: "akron",
    name: "Swensons Drive-In",
    cuisine: "American/Burgers",
    description: "An Akron institution since 1934, Swensons is famous for their Galley Boy burger and milkshakes. The classic drive-in service adds to the nostalgic experience.",
    address: "40 S Hawkins Ave, Akron, OH 44313",
    websiteUrl: "https://swensonsdriveins.com/",
    distanceFromCampus: "2.3 miles",
    priceRange: "$"
  },
  {
    id: "diamond-grille-akron",
    schoolId: "akron",
    name: "The Diamond Grille",
    cuisine: "Steakhouse",
    description: "Open since 1935 and still taking cash or check only, this flame-broiled steakhouse is an Akron landmark. Regulars know to walk in through the back door.",
    address: "77 W Market St, Akron, OH 44308",
    websiteUrl: "http://www.diamondgrille.com/",
    distanceFromCampus: "0.8 miles",
    priceRange: "$$$"
  },
  {
    id: "crave-akron",
    schoolId: "akron",
    name: "Crave",
    cuisine: "New American",
    description: "Akron natives Aaron and Dana Hervey have run this downtown dining room since 2001. Readers of Akron Life have voted it a top restaurant downtown.",
    address: "156 S Main St, Akron, OH 44308",
    websiteUrl: "https://www.eatdrinkcrave.com/",
    distanceFromCampus: "0.6 miles",
    priceRange: "$$$"
  },
  {
    id: "cilantro-akron",
    schoolId: "akron",
    name: "Cilantro Thai & Sushi",
    cuisine: "Thai/Japanese",
    description: "This Thai and sushi kitchen opened in 2009 in a former bank building next to Canal Park. Signal Akron readers named it a best restaurant in the city in 2024 and 2025.",
    address: "326 S Main St, Akron, OH 44308",
    websiteUrl: "https://cilantrothai.com/",
    distanceFromCampus: "0.6 miles",
    priceRange: "$$"
  },
  {
    id: "akron-family-restaurant-akron",
    schoolId: "akron",
    name: "Akron Family Restaurant",
    cuisine: "Breakfast/Diner",
    description: "A family-run diner since 1986 and the breakfast table where the city's politicians and business leaders meet. Expect eggs, pancakes and a full cup of coffee.",
    address: "250 W Market St, Akron, OH 44303",
    websiteUrl: "https://akronfamilyrestaurant.com/",
    distanceFromCampus: "1.0 miles",
    priceRange: "$"
  },
  {
    id: "eddies-cheesesteaks-akron",
    schoolId: "akron",
    name: "Eddies Famous Cheesesteaks",
    cuisine: "Cheesesteaks",
    description: "The Eddies name goes back to Ed Sutter's 1993 Akron pizza shop, and the Main Street grill keeps the cheesesteak tradition going. A short walk from campus for a quick, filling lunch.",
    address: "147 S Main St, Akron, OH 44308",
    websiteUrl: "https://eddiesfamouscheesesteaks.com/",
    distanceFromCampus: "0.5 miles",
    priceRange: "$"
  },

  // Ball State
  {
    id: "greekos-muncie",
    schoolId: "ballstate",
    name: "Greek's Pizzeria",
    cuisine: "Pizza",
    description: "A Muncie staple, Greek's serves hand-crafted pizzas with a signature thin crust. Their breadsticks with cheese are a must-try for any Ball State student.",
    address: "1600 W University Ave, Muncie, IN 47303",
    websiteUrl: "https://www.greekspizzeria.com/",
    distanceFromCampus: "0.3 miles",
    priceRange: "$$"
  },
  {
    id: "the-chug-muncie",
    schoolId: "ballstate",
    name: "The Chug",
    cuisine: "American Pub",
    description: "This iconic Ball State bar and grill is known for its burgers and lively atmosphere. The Double Chug burger is a local legend, featuring two patties with all the fixings.",
    address: "409 N Martin St, Muncie, IN 47303",
    distanceFromCampus: "0.2 miles",
    priceRange: "$"
  },
  {
    id: "queer-chocolatier-muncie",
    schoolId: "ballstate",
    name: "Queer Chocolatier",
    cuisine: "Chocolate/Cafe",
    description: "A welcoming chocolate shop and cafe known for its handmade confections and coffee. The inclusive atmosphere makes it a favorite gathering spot for students.",
    address: "103 N High St, Muncie, IN 47305",
    distanceFromCampus: "1.0 miles",
    priceRange: "$$"
  },
  {
    id: "the-cup-muncie",
    schoolId: "ballstate",
    name: "The Cup",
    cuisine: "Coffee/Breakfast",
    description: "The Village's coffee house since 2012, pouring espresso and serving bagels and paninis. Breakfast runs until mid-afternoon, which suits a student schedule.",
    address: "1606 W University Ave, Muncie, IN 47303",
    websiteUrl: "http://thecupmuncie.com/",
    distanceFromCampus: "0.4 miles",
    priceRange: "$"
  },
  {
    id: "sunshine-cafe-muncie",
    schoolId: "ballstate",
    name: "Sunshine Cafe",
    cuisine: "Breakfast/Diner",
    description: "Muncie's longest continuously operating restaurant: it opened as a Waffle House in 1972 and the same family has run it since. Breakfast is served all day.",
    address: "3113 N Oakwood Ave, Muncie, IN 47303",
    websiteUrl: "https://sunshinecafemuncie.com/",
    distanceFromCampus: "1.0 miles",
    priceRange: "$"
  },
  {
    id: "by-hand-and-fork-muncie",
    schoolId: "ballstate",
    name: "By Hand and Fork",
    cuisine: "Breakfast/Brunch",
    description: "A Wheeling Avenue brunch room serving omelets, eggs Benedict and pancakes. The Ball State Daily News named it the city's favorite brunch.",
    address: "1617 N Wheeling Ave, Muncie, IN 47303",
    websiteUrl: "https://byhandandforkin.com/",
    distanceFromCampus: "1.2 miles",
    priceRange: "$$"
  },
  {
    id: "roots-burger-bar-muncie",
    schoolId: "ballstate",
    name: "Roots Burger Bar",
    cuisine: "Burgers",
    description: "Scotty's Brewhouse founder Scott Wise opened Roots in 2019 in the original Scotty's building at the edge of campus. Burgers and bar food, steps from the dorms.",
    address: "1700 W University Ave, Muncie, IN 47303",
    websiteUrl: "https://rootsburgerbar.com/",
    distanceFromCampus: "0.2 miles",
    priceRange: "$$"
  },
  {
    id: "savages-ale-house-muncie",
    schoolId: "ballstate",
    name: "Savage's Ale House",
    cuisine: "American Pub",
    description: "A small downtown ale house with craft beer and a pool table. Tasting Table named it Indiana's best hole-in-the-wall restaurant in 2024.",
    address: "127 N High St, Muncie, IN 47305",
    distanceFromCampus: "1.3 miles",
    priceRange: "$$"
  },
  {
    id: "heorot-muncie",
    schoolId: "ballstate",
    name: "The Heorot Pub & Draught House",
    cuisine: "Pub/Pizza",
    description: "A medieval-themed pub with dozens of taps and hundreds of bottles. The kitchen serves Bruce's square pizza, a Muncie favorite.",
    address: "219 S Walnut St, Muncie, IN 47305",
    websiteUrl: "http://theheorotpub.com/",
    distanceFromCampus: "1.4 miles",
    priceRange: "$$"
  },
  {
    id: "elm-street-brewing-muncie",
    schoolId: "ballstate",
    name: "Elm Street Brewing Co.",
    cuisine: "Brewpub",
    description: "Downtown Muncie's first brewery, opened at the end of 2016, with a kitchen added in 2018. A local spot for a pint and a plate away from campus.",
    address: "519 N Elm St, Muncie, IN 47305",
    websiteUrl: "http://elmstbrewing.com/",
    distanceFromCampus: "1.4 miles",
    priceRange: "$$"
  },

  // Bowling Green
  {
    id: "sams-bg",
    schoolId: "bowlinggreen",
    name: "Sam B's Restaurant",
    cuisine: "American",
    description: "A Bowling Green tradition since 1972, Sam B's offers a diverse menu from steaks to pasta in a casual setting. Their outdoor patio is perfect for nice weather.",
    address: "163 S Main St, Bowling Green, OH 43402",
    websiteUrl: "https://www.sambs.com/",
    distanceFromCampus: "0.6 miles",
    priceRange: "$$"
  },
  {
    id: "myles-pizza-bg",
    schoolId: "bowlinggreen",
    name: "Myles' Pizza Pub",
    cuisine: "Pizza",
    description: "Though the original closed in 2017, Myles' has reopened and continues its legacy as BG's most beloved pizza spot. Their thick-crust pizzas loaded with toppings are worth the wait.",
    address: "140 E Wooster St, Bowling Green, OH 43402",
    distanceFromCampus: "0.4 miles",
    priceRange: "$$"
  },
  {
    id: "grounds-for-thought-bg",
    schoolId: "bowlinggreen",
    name: "Grounds For Thought",
    cuisine: "Coffee/Cafe",
    description: "Popular study spot combining a coffee shop, bookstore, and local art gallery. Their house-roasted coffee and homemade pastries make this a BGSU student favorite.",
    address: "174 S Main St, Bowling Green, OH 43402",
    websiteUrl: "https://www.groundsforthought.com/",
    distanceFromCampus: "0.6 miles",
    priceRange: "$"
  },
  {
    id: "kabob-it-bg",
    schoolId: "bowlinggreen",
    name: "Kabob It",
    cuisine: "Middle Eastern",
    description: "Authentic Middle Eastern cuisine with generous portions. Their shawarma, falafel, and signature garlic sauce have a loyal following among BGSU students.",
    address: "1616 E Wooster St, Bowling Green, OH 43402",
    distanceFromCampus: "0.5 miles",
    priceRange: "$$"
  },
  {
    id: "campus-pollyeyes-bg",
    schoolId: "bowlinggreen",
    name: "Campus Pollyeyes",
    cuisine: "Pizza",
    description: "BGSU's pizza pub since 1978 and the self-proclaimed home of the world famous stuffed breadstick. Order the breadsticks and a pizza to share.",
    address: "440 E Court St, Bowling Green, OH 43402",
    websiteUrl: "https://campuspollyeyes.com/",
    distanceFromCampus: "0.3 miles",
    priceRange: "$$"
  },
  {
    id: "pagliais-bg",
    schoolId: "bowlinggreen",
    name: "Pagliai's Pizza",
    cuisine: "Pizza/Italian",
    description: "George Nicholson opened Pagliai's in 1967 at age 19 and later spun off Campus Pollyeyes. The Italian buffet and thin-crust pizza are still locally owned.",
    address: "945 S Main St, Bowling Green, OH 43402",
    websiteUrl: "https://www.pagliaisbg.com/",
    distanceFromCampus: "1.2 miles",
    priceRange: "$$"
  },
  {
    id: "becketts-bg",
    schoolId: "bowlinggreen",
    name: "Beckett's Burger Bar",
    cuisine: "Burgers",
    description: "The Strata family bought Beckett's in 2007 and three generations work there now. Local readers have voted its burgers the best in Bowling Green.",
    address: "163 S Main St, Bowling Green, OH 43402",
    websiteUrl: "https://www.bgbecketts.com/",
    distanceFromCampus: "0.8 miles",
    priceRange: "$$"
  },
  {
    id: "trotters-bg",
    schoolId: "bowlinggreen",
    name: "Trotter's Tavern",
    cuisine: "Steakhouse/Pub",
    description: "Open since 1994 and known for the Little Brown Jug steak, which local readers have voted the best steak in Wood County. A Main Street stop before or after a game.",
    address: "119 N Main St, Bowling Green, OH 43402",
    websiteUrl: "https://www.trottersbg.com/",
    distanceFromCampus: "0.8 miles",
    priceRange: "$$"
  },
  {
    id: "easystreet-bg",
    schoolId: "bowlinggreen",
    name: "Easystreet Cafe",
    cuisine: "American Cafe",
    description: "Serving Bowling Green for more than 35 years and known for its French onion soup and hand-cut onion rings. A low-key lunch and dinner room downtown.",
    address: "104 S Main St, Bowling Green, OH 43402",
    websiteUrl: "https://easystreetbg.com/",
    distanceFromCampus: "0.7 miles",
    priceRange: "$$"
  },
  {
    id: "juniper-brewing-bg",
    schoolId: "bowlinggreen",
    name: "Juniper Brewing Company",
    cuisine: "Brewpub/Coffee",
    description: "BGSU alumni Zach and Chris Tracy opened Juniper in 2021 and now run three storefronts on Main Street. Beer, coffee and pub food under one roof.",
    address: "145 S Main St, Bowling Green, OH 43402",
    websiteUrl: "https://www.juniperbrew.com/",
    distanceFromCampus: "0.7 miles",
    priceRange: "$$"
  },

  // Central Michigan
  {
    id: "mountain-town-cmu",
    schoolId: "centralmichigan",
    name: "Mountain Town Station",
    cuisine: "American/Brewery",
    description: "Housed in a historic train depot, Mountain Town offers house-brewed beers and a diverse menu. Their prime rib and salmon are local favorites.",
    address: "506 W Broadway St, Mt Pleasant, MI 48858",
    websiteUrl: "https://www.mountaintown.com/",
    distanceFromCampus: "0.8 miles",
    priceRange: "$$$"
  },
  {
    id: "dogs-shake-cmu",
    schoolId: "centralmichigan",
    name: "Dog's & Shake",
    cuisine: "American",
    description: "Casual spot serving up gourmet hot dogs, burgers, and milkshakes. Their creative toppings and affordable prices make it a CMU student staple.",
    address: "1218 S Mission St, Mt Pleasant, MI 48858",
    distanceFromCampus: "0.5 miles",
    priceRange: "$"
  },
  {
    id: "pisanello-cmu",
    schoolId: "centralmichigan",
    name: "Pisanello's Pizza",
    cuisine: "Pizza",
    description: "A Mt. Pleasant institution serving delicious pizza with a wide variety of toppings. Their special crust recipe and generous portions keep CMU students coming back.",
    address: "110 W Pickard St, Mt Pleasant, MI 48858",
    websiteUrl: "https://www.pisanellospizza.com/",
    distanceFromCampus: "1.0 miles",
    priceRange: "$$"
  },
  {
    id: "max-and-emilys-cmu",
    schoolId: "centralmichigan",
    name: "Max & Emily's",
    cuisine: "Sandwiches/Cafe",
    description: "Popular cafe known for their gourmet sandwiches, soups, and salads. They often host live music in the summer, making it a community hub.",
    address: "125 E Broadway St, Mt Pleasant, MI 48858",
    websiteUrl: "https://www.maxandemilys.com/",
    distanceFromCampus: "0.7 miles",
    priceRange: "$$"
  },
  {
    id: "greentree-cmu",
    schoolId: "centralmichigan",
    name: "Greentree Co-op",
    cuisine: "Health Food/Cafe",
    description: "Community-owned grocery and cafe serving fresh, organic meals. Their vegetarian and vegan options are especially popular with health-conscious students.",
    address: "214 N Franklin St, Mt Pleasant, MI 48858",
    websiteUrl: "https://www.greentree.coop/",
    distanceFromCampus: "0.9 miles",
    priceRange: "$$"
  },
  {
    id: "pixie-cmu",
    schoolId: "centralmichigan",
    name: "Pixie Restaurant",
    cuisine: "Diner",
    description: "Mount Pleasant's first drive-in, open since 1948, serving coney dogs, burgers and shakes. Finishers of its food challenge get their names written on the walls.",
    address: "302 N Mission St, Mount Pleasant, MI 48858",
    websiteUrl: "http://pixieeats.com/",
    distanceFromCampus: "1.0 miles",
    priceRange: "$"
  },
  {
    id: "the-cabin-cmu",
    schoolId: "centralmichigan",
    name: "The Cabin",
    cuisine: "Pizza",
    description: "Open since 1934 with one of the area's first post-Prohibition liquor licenses. CM Life readers keep voting its pizza and Cabin Sticks the best in town.",
    address: "930 W Broomfield St, Mt Pleasant, MI 48858",
    websiteUrl: "https://cabinmp.com/",
    distanceFromCampus: "0.8 miles",
    priceRange: "$$"
  },
  {
    id: "freddies-tavern-cmu",
    schoolId: "centralmichigan",
    name: "Freddie's Tavern",
    cuisine: "Burgers/Bar Food",
    description: "Pouring since 1981 and an eight-time winner of the local best burger vote. The broasted chicken and chili have their own followings.",
    address: "705 S Adams St, Mt Pleasant, MI 48858",
    websiteUrl: "https://www.freddiestavernmp.com/",
    distanceFromCampus: "1.0 miles",
    priceRange: "$$"
  },
  {
    id: "pizza-king-cmu",
    schoolId: "centralmichigan",
    name: "Pizza King",
    cuisine: "Pizza",
    description: "Billed as Mount Pleasant's oldest pizzeria, serving since 1962. Order a party pizza for a dorm room or a tailgate.",
    address: "600 S Mission St, Mount Pleasant, MI 48858",
    websiteUrl: "https://www.pizzakingmtp.com/",
    distanceFromCampus: "0.8 miles",
    priceRange: "$$"
  },
  {
    id: "ignite-donuts-cmu",
    schoolId: "centralmichigan",
    name: "Ignite Donuts",
    cuisine: "Donuts/Coffee",
    description: "Started by a CMU entrepreneurship alumnus out of the university's New Venture Competition. Gourmet donuts sold on campus and at home football games.",
    address: "2208 S Mission St, Mount Pleasant, MI 48858",
    websiteUrl: "https://ignitedonuts.com/",
    distanceFromCampus: "1.1 miles",
    priceRange: "$"
  },

  // Eastern Michigan
  {
    id: "sidetrack-emu",
    schoolId: "easternmichigan",
    name: "Sidetrack Bar & Grill",
    cuisine: "American Pub",
    description: "Historic bar known for award-winning burgers and extensive beer selection. The railroad-themed interior and patio seating make it a unique Ypsilanti experience.",
    address: "56 E Cross St, Ypsilanti, MI 48198",
    websiteUrl: "https://www.sidetrackbarandgrill.com/",
    distanceFromCampus: "1.5 miles",
    priceRange: "$$"
  },
  {
    id: "aubrees-emu",
    schoolId: "easternmichigan",
    name: "Aubree's Pizzeria & Grill",
    cuisine: "Pizza/American",
    description: "Local chain serving Detroit-style deep dish pizza and pub fare. Their EMU student specials make it a popular spot for campus gatherings.",
    address: "39 E Cross St, Ypsilanti, MI 48198",
    websiteUrl: "https://www.aubrees.com/",
    distanceFromCampus: "1.5 miles",
    priceRange: "$$"
  },
  {
    id: "maejes-emu",
    schoolId: "easternmichigan",
    name: "Maiz Mexican Cantina",
    cuisine: "Mexican",
    description: "Authentic Mexican cuisine with a modern twist. Their fresh guacamole prepared tableside and creative margaritas are highlights.",
    address: "36 E Cross St, Ypsilanti, MI 48198",
    websiteUrl: "https://www.eatatmaiz.com/",
    distanceFromCampus: "1.5 miles",
    priceRange: "$$"
  },
  {
    id: "beezy-emu",
    schoolId: "easternmichigan",
    name: "Beezy's Cafe",
    cuisine: "Cafe/Sandwiches",
    description: "Simple, fresh cafe food served in a cozy environment. Their breakfast sandwiches and homemade soups are perfect for studying or casual meetings.",
    address: "20 N Washington St, Ypsilanti, MI 48197",
    distanceFromCampus: "1.0 miles",
    priceRange: "$"
  },
  {
    id: "tower-inn-emu",
    schoolId: "easternmichigan",
    name: "Tower Inn Cafe",
    cuisine: "Pizza/Greek",
    description: "Campus favorite offering pizza, Greek specialties, and American classics. Their proximity to EMU makes it perfect for a quick bite between classes.",
    address: "701 W Cross St, Ypsilanti, MI 48197",
    websiteUrl: "https://www.towerinncafe.com/",
    distanceFromCampus: "0.3 miles",
    priceRange: "$$"
  },
  {
    id: "the-bomber-emu",
    schoolId: "easternmichigan",
    name: "The Bomber Restaurant",
    cuisine: "Breakfast/Diner",
    description: "Open since 1936 and filled with Rosie the Riveter memorabilia from the Willow Run plant. Known for the Bomber Breakfast and Cap'n Crunch French toast.",
    address: "306 E Michigan Ave, Ypsilanti, MI 48198",
    websiteUrl: "https://bomberrestaurant.net/",
    distanceFromCampus: "1.0 miles",
    priceRange: "$$"
  },
  {
    id: "dom-bakeries-emu",
    schoolId: "easternmichigan",
    name: "Dom Bakeries",
    cuisine: "Donuts/Bakery",
    description: "A family-run donut shop with a drive-thru, on Yelp's list of the top 100 doughnut shops in America. Get there early for the filled ones.",
    address: "1305 Washtenaw Ave, Ypsilanti, MI 48197",
    websiteUrl: "https://dombakeriesypsi.com/",
    distanceFromCampus: "0.7 miles",
    priceRange: "$"
  },
  {
    id: "roys-squeeze-inn-emu",
    schoolId: "easternmichigan",
    name: "Roy's Squeeze Inn",
    cuisine: "Burgers",
    description: "Roy Tillman opened this cash-only burger stand in 1952 and the horseshoe counter is still there. Try the Big Cheese Squeeze.",
    address: "1315 E Michigan Ave, Ypsilanti, MI 48198",
    websiteUrl: "https://royssqueezeinn.com/",
    distanceFromCampus: "1.5 miles",
    priceRange: "$"
  },
  {
    id: "lucas-family-dining-emu",
    schoolId: "easternmichigan",
    name: "Luca's Family Dining",
    cuisine: "Diner/Coney",
    description: "A Greek-owned coney island and family diner serving Ypsilanti for more than 40 years. Breakfast is available all day.",
    address: "309 E Michigan Ave, Ypsilanti, MI 48198",
    websiteUrl: "https://lucasypsi.com/",
    distanceFromCampus: "1.0 miles",
    priceRange: "$"
  },
  {
    id: "bellflower-emu",
    schoolId: "easternmichigan",
    name: "Bellflower",
    cuisine: "New American",
    description: "Opened in 2020 in the old Michigan Bell telephone exchange. Chef Dan Klenotic was a 2024 James Beard semifinalist for Best Chef: Great Lakes.",
    address: "209 Pearl St, Ypsilanti, MI 48197",
    websiteUrl: "http://bellflowerypsi.com/",
    distanceFromCampus: "0.7 miles",
    priceRange: "$$"
  },

  // Buffalo
  {
    id: "duffs-buffalo",
    schoolId: "buffalo",
    name: "Duff's Famous Wings",
    cuisine: "Wings",
    description: "No trip to Buffalo is complete without authentic Buffalo wings, and Duff's is among the best. Their sauce ranges from mild to 'Death Sauce' for the brave.",
    address: "3651 Sheridan Dr, Amherst, NY 14226",
    websiteUrl: "https://www.duffswings.com/",
    distanceFromCampus: "1.2 miles",
    priceRange: "$$"
  },
  {
    id: "lake-effect-buffalo",
    schoolId: "buffalo",
    name: "Lake Effect Diner",
    cuisine: "Diner",
    description: "Housed in a classic 1950s diner car, Lake Effect serves up homemade comfort food. Their breakfast is served all day, making it perfect for students recovering from late nights.",
    address: "3165 Main St, Buffalo, NY 14214",
    distanceFromCampus: "0.3 miles",
    priceRange: "$"
  },
  {
    id: "anchor-bar-buffalo",
    schoolId: "buffalo",
    name: "Anchor Bar",
    cuisine: "Wings",
    description: "The birthplace of the original Buffalo wing in 1964. A must-visit for any wing enthusiast and UB student seeking to experience Buffalo's culinary claim to fame.",
    address: "1047 Main St, Buffalo, NY 14209",
    websiteUrl: "https://www.anchorbar.com/",
    distanceFromCampus: "2.5 miles",
    priceRange: "$$"
  },
  {
    id: "teds-buffalo",
    schoolId: "buffalo",
    name: "Ted's Hot Dogs",
    cuisine: "American",
    description: "A Buffalo institution since 1927, Ted's charcoal-broiled hot dogs are legendary. Their homemade relish and loganberry drinks are regional specialties.",
    address: "2312 Sheridan Dr, Tonawanda, NY 14150",
    websiteUrl: "https://www.tedshotdogs.com/",
    distanceFromCampus: "3.1 miles",
    priceRange: "$"
  },
  {
    id: "amy-place-buffalo",
    schoolId: "buffalo",
    name: "Amy's Place",
    cuisine: "Lebanese/Vegan",
    description: "Beloved by UB students for its affordable Lebanese-American cuisine with plenty of vegetarian and vegan options. The lentil berry sandwich is a local favorite.",
    address: "3234 Main St, Buffalo, NY 14214",
    distanceFromCampus: "0.2 miles",
    priceRange: "$"
  },
  {
    id: "break-n-eggs-buffalo",
    schoolId: "buffalo",
    name: "Break'n Eggs Crêperie",
    cuisine: "Breakfast/Crepes",
    description: "A French-Canadian creperie opened in 2012 by a Quebec-born owner and a Buffalo chef. This Sweet Home Road shop is steps from North Campus and its only location.",
    address: "1280 Sweet Home Rd, Amherst, NY 14228",
    websiteUrl: "https://www.breakneggs-creperie.com/",
    distanceFromCampus: "0.7 miles",
    priceRange: "$$"
  },
  {
    id: "falafel-bar-buffalo",
    schoolId: "buffalo",
    name: "The Falafel Bar",
    cuisine: "Middle Eastern",
    description: "A chef-owned Sheridan Drive spot with a Buffalo-only order: green wings tossed in a house sauce of chiles, cilantro, garlic and lemon.",
    address: "3545 Sheridan Dr, Amherst, NY 14226",
    websiteUrl: "https://thefalafelbar.com/",
    distanceFromCampus: "1.1 miles",
    priceRange: "$$"
  },
  {
    id: "anchi-buffalo",
    schoolId: "buffalo",
    name: "Anchi A La Carte",
    cuisine: "Vietnamese",
    description: "Pho, banh mi and bun bo Hue from a small Maple Road kitchen. Yelp put it in its Top 100 Places to Eat in the U.S. in 2024.",
    address: "4224 Maple Rd, Amherst, NY 14226",
    websiteUrl: "https://www.anchialacarte.com/",
    distanceFromCampus: "1.7 miles",
    priceRange: "$$"
  },
  {
    id: "yings-buffalo",
    schoolId: "buffalo",
    name: "Yings Wings and Things",
    cuisine: "Chinese/Wings",
    description: "A family-owned Amherst original since 1988, open until 4 a.m. every night. The late-night stop for wings and Chinese takeout after a study session.",
    address: "809 Millersport Hwy, Amherst, NY 14226",
    websiteUrl: "https://yings.us/",
    distanceFromCampus: "1.2 miles",
    priceRange: "$"
  },
  {
    id: "brunners-tavern-buffalo",
    schoolId: "buffalo",
    name: "Brunner's Tavern",
    cuisine: "Neighborhood Pub",
    description: "Pouring on the same corner since 1915 and run by the Brinkworth family for generations. Wings, steak sandwiches and a Friday fish fry, cash only.",
    address: "3989 Main St, Amherst, NY 14226",
    websiteUrl: "https://brunnerstavernamherst.com/",
    distanceFromCampus: "0.7 miles",
    priceRange: "$$"
  },

  // Toledo
  {
    id: "tony-packos-toledo",
    schoolId: "toledo",
    name: "Tony Packo's",
    cuisine: "Hungarian-American",
    description: "Made famous by M*A*S*H, Tony Packo's serves their legendary Hungarian hot dogs and other specialties. Don't miss the chance to see the collection of celebrity-signed hot dog buns.",
    address: "1902 Front St, Toledo, OH 43605",
    websiteUrl: "https://www.tonypacko.com/",
    distanceFromCampus: "3.5 miles",
    priceRange: "$$"
  },
  {
    id: "kengo-toledo",
    schoolId: "toledo",
    name: "Kengo Sushi & Yakitori",
    cuisine: "Japanese",
    description: "This upscale yet approachable spot offers authentic Japanese cuisine. The chef's choice sashimi platter is perfect for special occasions.",
    address: "38 S Saint Clair St, Toledo, OH 43604",
    distanceFromCampus: "2.8 miles",
    priceRange: "$$$"
  },
  {
    id: "balance-toledo",
    schoolId: "toledo",
    name: "Balance Pan-Asian Grille",
    cuisine: "Asian Fusion",
    description: "Modern, healthy Asian bowls with fresh ingredients. Rocket students love their affordable, customizable options and the trendy, energetic atmosphere.",
    address: "5860 N Main St, Sylvania, OH 43560",
    websiteUrl: "https://www.balancegrille.com/",
    distanceFromCampus: "1.7 miles",
    priceRange: "$$"
  },
  {
    id: "registry-bistro-toledo",
    schoolId: "toledo",
    name: "Registry Bistro",
    cuisine: "New American",
    description: "Upscale farm-to-table dining in downtown Toledo. Perfect for special occasions or when parents are visiting. Their seasonal menu showcases local ingredients.",
    address: "144 N Superior St, Toledo, OH 43604",
    websiteUrl: "https://www.registrybistro.com/",
    distanceFromCampus: "2.5 miles",
    priceRange: "$$$"
  },
  {
    id: "shorty-toledo",
    schoolId: "toledo",
    name: "Shorty's True American Roadhouse",
    cuisine: "BBQ",
    description: "Toledo's premier BBQ spot with slow-smoked meats and classic sides. Their pulled pork and mac & cheese are local favorites for Rocket tailgating.",
    address: "5111 Monroe St, Toledo, OH 43623",
    websiteUrl: "https://www.shortysbbq.com/",
    distanceFromCampus: "2.0 miles",
    priceRange: "$$"
  },
  {
    id: "stubborn-brother-toledo",
    schoolId: "toledo",
    name: "The Stubborn Brother Pizza Bar",
    cuisine: "Pizza",
    description: "Opened in 2019 by a member of Toledo's Mancy restaurant family, right on the edge of campus. The thin-crust pies are a pregame staple.",
    address: "3115 W Bancroft St, Toledo, OH 43606",
    websiteUrl: "https://stubbornbrother.com/",
    distanceFromCampus: "0.4 miles",
    priceRange: "$$"
  },
  {
    id: "uncle-johns-pancake-toledo",
    schoolId: "toledo",
    name: "Uncle John's Pancake House",
    cuisine: "Breakfast",
    description: "A Toledo breakfast favorite since 1963. After 60 years on Secor Road it moved into the university's Gateway Plaza, so pancakes are now a short walk away.",
    address: "1440 Secor Rd, Toledo, OH 43607",
    websiteUrl: "https://unclejohnspancakehouse.com/",
    distanceFromCampus: "0.6 miles",
    priceRange: "$"
  },
  {
    id: "rice-blvd-toledo",
    schoolId: "toledo",
    name: "Rice Blvd",
    cuisine: "Korean/Japanese",
    description: "Ramen, sushi, bento and rice bowls in the university's own Dorr Street Gateway development. It is on the school's list of campus-area places to eat.",
    address: "1440 Secor Rd, Toledo, OH 43607",
    websiteUrl: "http://riceblvd.com/",
    distanceFromCampus: "0.6 miles",
    priceRange: "$$"
  },
  {
    id: "the-beirut-toledo",
    schoolId: "toledo",
    name: "The Beirut",
    cuisine: "Lebanese",
    description: "Labib Hajjar and Riad Abou-Arraj opened The Beirut in 1977, building on their 1974 bakery. Alumni still come back for the Lebanese plates and pita.",
    address: "4082 Monroe St, Toledo, OH 43606",
    websiteUrl: "https://beirutrestaurant.com/",
    distanceFromCampus: "1.5 miles",
    priceRange: "$$"
  },
  {
    id: "pizza-cat-toledo",
    schoolId: "toledo",
    name: "Pizza Cat",
    cuisine: "Pizza",
    description: "Matt Wojtowicz opened Pizza Cat in 2017 and built a following on deliberately weird pies. Slices stay available until late.",
    address: "4034 Monroe St, Toledo, OH 43606",
    websiteUrl: "https://pizzacat.com/",
    distanceFromCampus: "1.5 miles",
    priceRange: "$"
  },

  // Massachusetts
  {
    id: "antonios-pizza-massachusetts",
    schoolId: "massachusetts",
    name: "Antonio's Pizza",
    cuisine: "Pizza",
    description: "Famous for their creative pizza slices, Antonio's is a Massachusetts institution. Their unique toppings and combinations make this a must-visit spot for students and visitors alike.",
    address: "31 N Pleasant St, Amherst, MA 01002",
    websiteUrl: "https://www.antoniospizza.com/",
    distanceFromCampus: "1.2 miles",
    priceRange: "$"
  },
  {
    id: "amherst-brewing-massachusetts",
    schoolId: "massachusetts",
    name: "Amherst Brewing",
    cuisine: "American/Brewery",
    description: "Craft beer and elevated pub food make this a popular gathering spot. Their outdoor beer garden is perfect for nice weather, and they often host live music and events.",
    address: "10 University Dr, Amherst, MA 01002",
    websiteUrl: "https://www.amherstbrewing.com/",
    distanceFromCampus: "1.5 miles",
    priceRange: "$$"
  },
  {
    id: "mission-cantina-massachusetts",
    schoolId: "massachusetts",
    name: "Mission Cantina",
    cuisine: "Mexican",
    description: "Authentic Mexican cuisine with creative cocktails. Their tacos and burritos are made with fresh ingredients, and the festive atmosphere makes it a favorite among students.",
    address: "485 West St, Amherst, MA 01002",
    websiteUrl: "https://www.missioncantinaamherst.com/",
    distanceFromCampus: "2.3 miles",
    priceRange: "$$"
  },
  {
    id: "black-sheep-massachusetts",
    schoolId: "massachusetts",
    name: "The Black Sheep",
    cuisine: "Deli/Bakery",
    description: "Beloved local deli and bakery serving breakfast and lunch. Their signature sandwiches, homemade bread, and pastries are must-tries for Massachusetts students.",
    address: "79 Main St, Amherst, MA 01002",
    websiteUrl: "https://www.blacksheepdeli.com/",
    distanceFromCampus: "1.0 miles",
    priceRange: "$$"
  },
  {
    id: "judie-massachusetts",
    schoolId: "massachusetts",
    name: "Judie's Restaurant",
    cuisine: "American",
    description: "An Amherst institution known for their signature popovers and creative American cuisine. A favorite for Parents Weekend and graduation celebrations.",
    address: "51 N Pleasant St, Amherst, MA 01002",
    distanceFromCampus: "1.1 miles",
    priceRange: "$$$"
  },
  {
    id: "amherst-coffee-massachusetts",
    schoolId: "massachusetts",
    name: "Amherst Coffee + Bar",
    cuisine: "Coffee/Cafe",
    description: "Opened in 2005 inside the Amherst Cinema building and the town's default study room. A whiskey bar was added in 2017.",
    address: "28 Amity St, Amherst, MA 01002",
    websiteUrl: "https://amherstcoffee.com/",
    distanceFromCampus: "1.0 miles",
    priceRange: "$"
  },
  {
    id: "miss-saigon-massachusetts",
    schoolId: "massachusetts",
    name: "Miss Saigon",
    cuisine: "Vietnamese",
    description: "Pho, banh mi and noodle bowls on North Pleasant Street. It opened in 2008 as Amherst's only Vietnamese restaurant and is still the student go-to.",
    address: "96 N Pleasant St, Amherst, MA 01002",
    websiteUrl: "https://www.misssaigonamherst.com/",
    distanceFromCampus: "0.8 miles",
    priceRange: "$$"
  },
  {
    id: "fresh-side-massachusetts",
    schoolId: "massachusetts",
    name: "Fresh Side",
    cuisine: "Southeast Asian",
    description: "A downtown fixture known for its tea rolls, which come in dozens of varieties with house peanut sauce. It also appears in the university's area restaurant guide.",
    address: "39 S Pleasant St, Amherst, MA 01002",
    websiteUrl: "https://www.freshsideamherstma.com/",
    distanceFromCampus: "0.9 miles",
    priceRange: "$$"
  },
  {
    id: "pasta-e-basta-massachusetts",
    schoolId: "massachusetts",
    name: "Pasta E Basta",
    cuisine: "Italian",
    description: "Open since 1996 with three floors of seating and a build-your-own menu of pastas and sauces. The town's non-chain Italian standby.",
    address: "26 Main St, Amherst, MA 01002",
    websiteUrl: "https://www.pastaebastaofamherst.com/",
    distanceFromCampus: "0.9 miles",
    priceRange: "$$"
  },
  {
    id: "ahop-massachusetts",
    schoolId: "massachusetts",
    name: "Amherst House of Pizza",
    cuisine: "Pizza",
    description: "Locals call it AHOP. Francisco Perez opened it in 2010 after learning pizza-making in town from the late Bruno Matarazzo.",
    address: "17 Montague Rd, Amherst, MA 01002",
    websiteUrl: "http://www.amhersthouseofpizza.com/",
    distanceFromCampus: "1.7 miles",
    priceRange: "$"
  },

  // Kent State
  {
    id: "mikes-place-kent",
    schoolId: "kentstate",
    name: "Mike's Place",
    cuisine: "American/Eclectic",
    description: "Quirky Kent landmark with eclectic decor and a massive menu. The unique atmosphere and generous portions make it a favorite among KSU students.",
    address: "1700 S Water St, Kent, OH 44240",
    websiteUrl: "https://www.mikesplacerestaurant.com/",
    distanceFromCampus: "0.5 miles",
    priceRange: "$$"
  },
  {
    id: "rays-place-kent",
    schoolId: "kentstate",
    name: "Ray's Place",
    cuisine: "American Pub",
    description: "Historic pub serving burgers, sandwiches, and local brews since 1937. Their famous 'MoFo' burger is a Kent State tradition.",
    address: "135 Franklin Ave, Kent, OH 44240",
    websiteUrl: "https://www.raysplacekent.com/",
    distanceFromCampus: "0.7 miles",
    priceRange: "$$"
  },
  {
    id: "wild-goats-kent",
    schoolId: "kentstate",
    name: "Wild Goats Café",
    cuisine: "Breakfast/Lunch",
    description: "Beloved breakfast and lunch spot with creative omelets and sandwiches. Their homemade corned beef hash is worth the weekend wait.",
    address: "319 W Main St, Kent, OH 44240",
    distanceFromCampus: "1.0 miles",
    priceRange: "$$"
  },
  {
    id: "taco-tontos-kent",
    schoolId: "kentstate",
    name: "Taco Tontos",
    cuisine: "Mexican",
    description: "Local Mexican joint known for massive burritos and creative tacos. Their salsa bar features unique homemade options that keep students coming back.",
    address: "123 Franklin Ave, Kent, OH 44240",
    distanceFromCampus: "0.7 miles",
    priceRange: "$"
  },
  {
    id: "twisted-meltz-kent",
    schoolId: "kentstate",
    name: "Twisted Meltz",
    cuisine: "Sandwiches",
    description: "Gourmet grilled cheese sandwiches with creative combinations. Founded by KSU alumni, the restaurant features Kent State themed sandwiches.",
    address: "164 E Main St, Kent, OH 44240",
    websiteUrl: "https://www.twistedmeltz.com/",
    distanceFromCampus: "0.8 miles",
    priceRange: "$$"
  },
  {
    id: "over-easy-kent",
    schoolId: "kentstate",
    name: "Over Easy at the Depot",
    cuisine: "Breakfast/Brunch",
    description: "Opened in 2019 and now inside Kent's 1875 Erie Railroad depot. Kent State readers voted it the best breakfast in town.",
    address: "152 Franklin Ave, Kent, OH 44240",
    websiteUrl: "http://www.overeasyatthedepot.com/",
    distanceFromCampus: "1.0 miles",
    priceRange: "$$"
  },
  {
    id: "franklin-square-deli-kent",
    schoolId: "kentstate",
    name: "Franklin Square Deli",
    cuisine: "Deli/Subs",
    description: "Serving downtown Kent since 1983, built on Italian full-loaf submarines. The shop's own slogan is where the competition comes to eat.",
    address: "108 S Water St, Kent, OH 44240",
    websiteUrl: "https://franklinsquaredeli.com/",
    distanceFromCampus: "0.9 miles",
    priceRange: "$"
  },
  {
    id: "bell-tower-brewing-kent",
    schoolId: "kentstate",
    name: "Bell Tower Brewing Co.",
    cuisine: "Brewpub",
    description: "Opened in 2021 inside an 1858 church, with a scratch kitchen to go with the beer. Kent State readers named it the best brewery in town.",
    address: "310 Park Ave, Kent, OH 44240",
    websiteUrl: "https://belltowerbrewing.com/",
    distanceFromCampus: "1.0 miles",
    priceRange: "$$"
  },
  {
    id: "luccis-place-kent",
    schoolId: "kentstate",
    name: "Lucci's Place",
    cuisine: "Pizza",
    description: "A family-run New York-style pizza shop. The Plain Dealer named its pie the best pizza in Portage County in 2016.",
    address: "405 E Main St, Kent, OH 44240",
    websiteUrl: "https://www.luccisplace.com/",
    distanceFromCampus: "0.7 miles",
    priceRange: "$$"
  },
  {
    id: "erie-street-kitchen-kent",
    schoolId: "kentstate",
    name: "Erie Street Kitchen",
    cuisine: "Southern/Hot Chicken",
    description: "A chef-driven kitchen inside The Venice Cafe, a Kent bar open since 1941. Nashville hot chicken is the draw.",
    address: "163 W Erie St, Kent, OH 44240",
    websiteUrl: "http://www.eriestreetkitchen.com/",
    distanceFromCampus: "0.9 miles",
    priceRange: "$$"
  },

  // Miami (Ohio)
  {
    id: "skipper-miami",
    schoolId: "miamioh",
    name: "Skipper's Pub & Top Deck",
    cuisine: "American Pub",
    description: "Longtime Miami University hangout featuring pub food and a lively atmosphere. The outdoor deck is perfect for nice weather gatherings.",
    address: "121 S Walnut St, Oxford, OH 45056",
    distanceFromCampus: "0.3 miles",
    priceRange: "$$"
  },
  {
    id: "bagel-miami",
    schoolId: "miamioh",
    name: "Bagel & Deli Shop",
    cuisine: "Sandwiches",
    description: "Oxford institution serving steamed bagel sandwiches with creative names. Open late for students with midnight cravings.",
    address: "119 E High St, Oxford, OH 45056",
    websiteUrl: "https://www.bagelanddeli.com/",
    distanceFromCampus: "0.2 miles",
    priceRange: "$"
  },
  {
    id: "mac-joes-miami",
    schoolId: "miamioh",
    name: "Mac & Joe's",
    cuisine: "American Pub",
    description: "Historic Oxford bar and grill serving pub favorites since 1946. A go-to spot for returning alumni and current students alike.",
    address: "21 E High St, Oxford, OH 45056",
    distanceFromCampus: "0.2 miles",
    priceRange: "$$"
  },
  {
    id: "kofenya-miami",
    schoolId: "miamioh",
    name: "Kofenya Coffee House",
    cuisine: "Coffee/Cafe",
    description: "Cozy coffee shop popular with students for studying. Their specialty drinks and homemade pastries provide the perfect fuel for all-nighters.",
    address: "38 W High St, Oxford, OH 45056",
    websiteUrl: "https://www.kofenyacoffee.com/",
    distanceFromCampus: "0.3 miles",
    priceRange: "$"
  },
  {
    id: "fiesta-charra-miami",
    schoolId: "miamioh",
    name: "Fiesta Charra",
    cuisine: "Mexican",
    description: "Authentic Mexican restaurant known for generous portions and strong margaritas. Their festive atmosphere makes it perfect for celebrations.",
    address: "25 W High St, Oxford, OH 45056",
    distanceFromCampus: "0.2 miles",
    priceRange: "$$"
  },
  {
    id: "pattersons-cafe-miami",
    schoolId: "miamioh",
    name: "Patterson's Café",
    cuisine: "Breakfast/Brunch",
    description: "Michael and Michelle Patterson took over the old Uptown Bakery in 2003 and serve breakfast all day. Pancakes, eggs Benedict and mimosas.",
    address: "103 W Spring St, Oxford, OH 45056",
    websiteUrl: "https://pattersonscafe.com/",
    distanceFromCampus: "0.4 miles",
    priceRange: "$$"
  },
  {
    id: "bodega-miami",
    schoolId: "miamioh",
    name: "Bodega Delicatessen",
    cuisine: "Deli",
    description: "Locally owned and feeding Miami students since 1989. The Lola Biscuit and the cinnamon rolls have a following of their own.",
    address: "11 W High St, Oxford, OH 45056",
    websiteUrl: "https://www.bodegaoxford.com/",
    distanceFromCampus: "0.3 miles",
    priceRange: "$"
  },
  {
    id: "sds-pizza-miami",
    schoolId: "miamioh",
    name: "SDS Pizza & Subs",
    cuisine: "Pizza",
    description: "The Amarantos family has run SDS since 1970 and has fed Miami students for more than 50 years. Deep-dish and a 29-inch party pizza are on the menu.",
    address: "7 E Chestnut St, Oxford, OH 45056",
    websiteUrl: "http://sdspizza.com/",
    distanceFromCampus: "0.2 miles",
    priceRange: "$"
  },
  {
    id: "steinkeller-miami",
    schoolId: "miamioh",
    name: "Steinkeller",
    cuisine: "German",
    description: "A Bavarian beer hall opened in 2000, with schnitzel, spatzle and a Reuben on the menu. Twenty German beers are served in a stone cellar.",
    address: "15 E High St, Oxford, OH 45056",
    websiteUrl: "https://www.steinkellercircle.com/",
    distanceFromCampus: "0.3 miles",
    priceRange: "$$"
  },
  {
    id: "paesanos-miami",
    schoolId: "miamioh",
    name: "Paesano's Pasta House",
    cuisine: "Italian",
    description: "A family-run pasta house since 2004, with scratch sauces and about 50 seats. No reservations, so go early on a game weekend.",
    address: "308 S Campus Ave, Oxford, OH 45056",
    websiteUrl: "https://paesanospastahouse.com/",
    distanceFromCampus: "0.6 miles",
    priceRange: "$$"
  },

  // Ohio
  {
    id: "casa-nueva-ohio",
    schoolId: "ohio",
    name: "Casa Nueva",
    cuisine: "Mexican/Local",
    description: "Worker-owned cooperative restaurant using local ingredients. Their creative Mexican-inspired dishes and lively atmosphere make it an Athens staple.",
    address: "6 W State St, Athens, OH 45701",
    websiteUrl: "https://www.casanueva.com/",
    distanceFromCampus: "0.5 miles",
    priceRange: "$$"
  },
  {
    id: "jackies-ohio",
    schoolId: "ohio",
    name: "Jackie O's Pub & Brewery",
    cuisine: "Brewpub",
    description: "Beloved local brewery with excellent pub food. Their craft beers have gained national recognition, and the rooftop patio offers great views of Athens.",
    address: "22 W Union St, Athens, OH 45701",
    websiteUrl: "https://jackieos.com/",
    distanceFromCampus: "0.4 miles",
    priceRange: "$$"
  },
  {
    id: "bagel-street-ohio",
    schoolId: "ohio",
    name: "Bagel Street Deli",
    cuisine: "Bagels/Sandwiches",
    description: "Popular spot for creative steamed bagel sandwiches. Their signature sandwich menu includes many OU-themed options.",
    address: "27 S Court St, Athens, OH 45701",
    distanceFromCampus: "0.3 miles",
    priceRange: "$"
  },
  {
    id: "union-street-ohio",
    schoolId: "ohio",
    name: "Union Street Diner",
    cuisine: "Diner",
    description: "24-hour diner serving breakfast all day. A lifesaver for students with late-night study sessions or post-Court Street cravings.",
    address: "20 W Stimson Ave, Athens, OH 45701",
    distanceFromCampus: "0.5 miles",
    priceRange: "$"
  },
  {
    id: "goodfellas-ohio",
    schoolId: "ohio",
    name: "Goodfellas Pizza",
    cuisine: "Pizza",
    description: "Late-night pizza joint famous for their giant slices. Perfect for grabbing a quick bite during a night out on Court Street.",
    address: "34 S Court St, Athens, OH 45701",
    distanceFromCampus: "0.3 miles",
    priceRange: "$"
  },
  {
    id: "donkey-coffee-ohio",
    schoolId: "ohio",
    name: "Donkey Coffee and Espresso",
    cuisine: "Coffee House",
    description: "Opened in 2002 with six rooms and 150 seats, and it serves only Fair Trade coffee. Ohio Magazine has named it the best coffee shop in the state.",
    address: "17 1/2 W Washington St, Athens, OH 45701",
    websiteUrl: "https://donkeycoffee.com/",
    distanceFromCampus: "0.2 miles",
    priceRange: "$"
  },
  {
    id: "obettys-ohio",
    schoolId: "ohio",
    name: "O'Betty's Red Hot",
    cuisine: "Hot Dogs",
    description: "A burlesque-themed hot dog shop that opened in 2003 inside the Cameron Building, the smallest building Uptown. It also holds a hot dog museum.",
    address: "15 W State St, Athens, OH 45701",
    websiteUrl: "http://www.obettys.com/",
    distanceFromCampus: "0.3 miles",
    priceRange: "$"
  },
  {
    id: "millers-chicken-ohio",
    schoolId: "ohio",
    name: "Miller's Chicken",
    cuisine: "Fried Chicken",
    description: "A family business at the edge of campus since the late 1940s, frying chicken since the mid-1960s. The sides and pies are made in house.",
    address: "235 W State St, Athens, OH 45701",
    websiteUrl: "http://millerschicken.com/",
    distanceFromCampus: "0.6 miles",
    priceRange: "$"
  },
  {
    id: "avalanche-pizza-ohio",
    schoolId: "ohio",
    name: "Avalanche Pizza",
    cuisine: "Pizza",
    description: "Its Godzilla pizza won best pizza in the USA at the World Pizza Championship in Salsomaggiore, Italy, in 2004. Local ingredients go on every pie.",
    address: "329 E State St, Athens, OH 45701",
    websiteUrl: "https://avalanchepizza.net/",
    distanceFromCampus: "0.5 miles",
    priceRange: "$$"
  },
  {
    id: "fluff-bakery-ohio",
    schoolId: "ohio",
    name: "Fluff Bakery",
    cuisine: "Bakery/Brunch",
    description: "Opened in 2010 and built around local farmers and producers. Waffles, biscuits and pastries make it a Court Street breakfast stop.",
    address: "8 N Court St, Athens, OH 45701",
    websiteUrl: "https://fluffbakery.com/",
    distanceFromCampus: "0.3 miles",
    priceRange: "$"
  },

  // Western Michigan
  {
    id: "bells-wmu",
    schoolId: "westernmichigan",
    name: "Bell's Eccentric Cafe",
    cuisine: "Brewpub",
    description: "Iconic Kalamazoo brewery with a great food menu. Their outdoor beer garden hosts live music, and the brewery tours are a must for beer enthusiasts.",
    address: "355 E Kalamazoo Ave, Kalamazoo, MI 49007",
    websiteUrl: "https://www.bellsbeer.com/",
    distanceFromCampus: "1.5 miles",
    priceRange: "$$"
  },
  {
    id: "food-dance-wmu",
    schoolId: "westernmichigan",
    name: "Food Dance",
    cuisine: "Farm-to-Table",
    description: "Farm-to-table restaurant committed to local sourcing. Their seasonal menu showcases Michigan's best ingredients in creative, approachable dishes.",
    address: "401 E Michigan Ave, Kalamazoo, MI 49007",
    websiteUrl: "https://www.fooddance.net/",
    distanceFromCampus: "1.7 miles",
    priceRange: "$$$"
  },
  {
    id: "crows-nest-wmu",
    schoolId: "westernmichigan",
    name: "Crow's Nest",
    cuisine: "Breakfast/Brunch",
    description: "Quirky third-floor cafe serving all-day breakfast. Their creative omelets and friendly service make it worth the wait on busy weekends.",
    address: "816 S Westnedge Ave, Kalamazoo, MI 49008",
    distanceFromCampus: "1.3 miles",
    priceRange: "$$"
  },
  {
    id: "studio-grill-wmu",
    schoolId: "westernmichigan",
    name: "Studio Grill",
    cuisine: "American",
    description: "Compact downtown spot known for amazing burgers. Their signature Studio Burger with peanut butter is surprisingly delicious.",
    address: "312 W Michigan Ave, Kalamazoo, MI 49007",
    distanceFromCampus: "1.5 miles",
    priceRange: "$$"
  },
  {
    id: "sweetwaters-wmu",
    schoolId: "westernmichigan",
    name: "Sweetwater's Donut Mill",
    cuisine: "Bakery",
    description: "24-hour donut shop beloved by WMU students. Their creative specialty donuts rotate regularly, and their coffee is the perfect complement.",
    address: "2138 S Westnedge Ave, Kalamazoo, MI 49008",
    websiteUrl: "https://www.sweetwatersdonuts.com/",
    distanceFromCampus: "2.0 miles",
    priceRange: "$"
  },
  {
    id: "university-roadhouse-wmu",
    schoolId: "westernmichigan",
    name: "University Roadhouse",
    cuisine: "American Pub",
    description: "A campus landmark for decades, sitting right on the edge of the WMU campus. Burgers, pasta and a full bar before or after a game.",
    address: "1332 W Michigan Ave, Kalamazoo, MI 49006",
    websiteUrl: "https://www.universityroadhouse.com/",
    distanceFromCampus: "0.4 miles",
    priceRange: "$$"
  },
  {
    id: "east-egg-wmu",
    schoolId: "westernmichigan",
    name: "East Egg Campus",
    cuisine: "Breakfast/Brunch",
    description: "A locally owned diner near campus known for cinnamon roll pancakes and from-scratch corned beef. The owners are WMU graduates.",
    address: "2628 W Michigan Ave, Kalamazoo, MI 49006",
    websiteUrl: "https://easteggs.com/campus/",
    distanceFromCampus: "0.5 miles",
    priceRange: "$$"
  },
  {
    id: "waldos-wmu",
    schoolId: "westernmichigan",
    name: "Waldo's Campus Tavern",
    cuisine: "Tavern",
    description: "The Bronco alumni bar across from Waldo Stadium. MLive named it the spot alumni of Kalamazoo schools remember most.",
    address: "1408 W Michigan Ave, Kalamazoo, MI 49006",
    websiteUrl: "https://waldoscampustavern.com/",
    distanceFromCampus: "0.4 miles",
    priceRange: "$"
  },
  {
    id: "bilbos-wmu",
    schoolId: "westernmichigan",
    name: "Bilbo's Pizza & Brewing Co.",
    cuisine: "Pizza/Brewery",
    description: "A locally owned Kalamazoo staple since 1976, with its own brewery and signature cheezy stix. Fifty years in the same business.",
    address: "3307 Stadium Dr, Kalamazoo, MI 49008",
    websiteUrl: "https://bilbospizza.com/",
    distanceFromCampus: "1.4 miles",
    priceRange: "$$"
  },
  {
    id: "fourth-coast-wmu",
    schoolId: "westernmichigan",
    name: "Fourth Coast Cafe & Bakery",
    cuisine: "Coffee/Bakery",
    description: "Created in 1992 and a long-running hangout for students in the Vine neighborhood. Coffee, bakery case and breakfast downstairs from Crow's Nest.",
    address: "816 S Westnedge Ave, Kalamazoo, MI 49008",
    websiteUrl: "http://fourthcoastcafe.com/",
    distanceFromCampus: "1.6 miles",
    priceRange: "$"
  }
];
