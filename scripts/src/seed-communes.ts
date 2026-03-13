import { db, communesTable } from "@workspace/db";
import { sql } from "drizzle-orm";

const communes = [
  // === BRETAGNE ===
  // Finistère (29)
  { nom: "Brest", codePostal: "29200", departement: "29", departementNom: "Finistère", region: "53", regionNom: "Bretagne", lat: 48.3905, lng: -4.4860 },
  { nom: "Quimper", codePostal: "29000", departement: "29", departementNom: "Finistère", region: "53", regionNom: "Bretagne", lat: 47.9981, lng: -4.0966 },
  { nom: "Landerneau", codePostal: "29800", departement: "29", departementNom: "Finistère", region: "53", regionNom: "Bretagne", lat: 48.4514, lng: -4.2503 },
  { nom: "Morlaix", codePostal: "29600", departement: "29", departementNom: "Finistère", region: "53", regionNom: "Bretagne", lat: 48.5773, lng: -3.8269 },
  { nom: "Quimperlé", codePostal: "29300", departement: "29", departementNom: "Finistère", region: "53", regionNom: "Bretagne", lat: 47.8737, lng: -3.5491 },
  { nom: "Douarnenez", codePostal: "29100", departement: "29", departementNom: "Finistère", region: "53", regionNom: "Bretagne", lat: 48.0967, lng: -4.3276 },
  { nom: "Concarneau", codePostal: "29900", departement: "29", departementNom: "Finistère", region: "53", regionNom: "Bretagne", lat: 47.8683, lng: -3.9177 },
  { nom: "Pont-l'Abbé", codePostal: "29120", departement: "29", departementNom: "Finistère", region: "53", regionNom: "Bretagne", lat: 47.8643, lng: -4.2200 },
  { nom: "Audierne", codePostal: "29770", departement: "29", departementNom: "Finistère", region: "53", regionNom: "Bretagne", lat: 48.0243, lng: -4.5373 },
  { nom: "Châteaulin", codePostal: "29150", departement: "29", departementNom: "Finistère", region: "53", regionNom: "Bretagne", lat: 48.1968, lng: -4.0824 },
  { nom: "Carhaix-Plouguer", codePostal: "29270", departement: "29", departementNom: "Finistère", region: "53", regionNom: "Bretagne", lat: 48.2780, lng: -3.5767 },
  { nom: "Plougastel-Daoulas", codePostal: "29470", departement: "29", departementNom: "Finistère", region: "53", regionNom: "Bretagne", lat: 48.3740, lng: -4.3680 },
  { nom: "Crozon", codePostal: "29160", departement: "29", departementNom: "Finistère", region: "53", regionNom: "Bretagne", lat: 48.2468, lng: -4.4942 },
  { nom: "Lesneven", codePostal: "29260", departement: "29", departementNom: "Finistère", region: "53", regionNom: "Bretagne", lat: 48.5706, lng: -4.3294 },
  { nom: "Pont-Aven", codePostal: "29930", departement: "29", departementNom: "Finistère", region: "53", regionNom: "Bretagne", lat: 47.8546, lng: -3.7474 },

  // Côtes-d'Armor (22)
  { nom: "Saint-Brieuc", codePostal: "22000", departement: "22", departementNom: "Côtes-d'Armor", region: "53", regionNom: "Bretagne", lat: 48.5143, lng: -2.7653 },
  { nom: "Lannion", codePostal: "22300", departement: "22", departementNom: "Côtes-d'Armor", region: "53", regionNom: "Bretagne", lat: 48.7326, lng: -3.4605 },
  { nom: "Dinan", codePostal: "22100", departement: "22", departementNom: "Côtes-d'Armor", region: "53", regionNom: "Bretagne", lat: 48.4557, lng: -2.0467 },
  { nom: "Guingamp", codePostal: "22200", departement: "22", departementNom: "Côtes-d'Armor", region: "53", regionNom: "Bretagne", lat: 48.5622, lng: -3.1508 },
  { nom: "Loudéac", codePostal: "22600", departement: "22", departementNom: "Côtes-d'Armor", region: "53", regionNom: "Bretagne", lat: 48.1770, lng: -2.7525 },
  { nom: "Plérin", codePostal: "22190", departement: "22", departementNom: "Côtes-d'Armor", region: "53", regionNom: "Bretagne", lat: 48.5499, lng: -2.7402 },
  { nom: "Lamballe", codePostal: "22400", departement: "22", departementNom: "Côtes-d'Armor", region: "53", regionNom: "Bretagne", lat: 48.4681, lng: -2.5127 },
  { nom: "Perros-Guirec", codePostal: "22700", departement: "22", departementNom: "Côtes-d'Armor", region: "53", regionNom: "Bretagne", lat: 48.8106, lng: -3.4457 },
  { nom: "Paimpol", codePostal: "22500", departement: "22", departementNom: "Côtes-d'Armor", region: "53", regionNom: "Bretagne", lat: 48.7793, lng: -3.0456 },
  { nom: "Tréguier", codePostal: "22220", departement: "22", departementNom: "Côtes-d'Armor", region: "53", regionNom: "Bretagne", lat: 48.7869, lng: -3.2297 },

  // Morbihan (56)
  { nom: "Vannes", codePostal: "56000", departement: "56", departementNom: "Morbihan", region: "53", regionNom: "Bretagne", lat: 47.6586, lng: -2.7582 },
  { nom: "Lorient", codePostal: "56100", departement: "56", departementNom: "Morbihan", region: "53", regionNom: "Bretagne", lat: 47.7483, lng: -3.3669 },
  { nom: "Pontivy", codePostal: "56300", departement: "56", departementNom: "Morbihan", region: "53", regionNom: "Bretagne", lat: 48.0668, lng: -2.9764 },
  { nom: "Auray", codePostal: "56400", departement: "56", departementNom: "Morbihan", region: "53", regionNom: "Bretagne", lat: 47.6656, lng: -2.9859 },
  { nom: "Hennebont", codePostal: "56700", departement: "56", departementNom: "Morbihan", region: "53", regionNom: "Bretagne", lat: 47.8014, lng: -3.2815 },
  { nom: "Ploërmel", codePostal: "56800", departement: "56", departementNom: "Morbihan", region: "53", regionNom: "Bretagne", lat: 47.9311, lng: -2.3975 },
  { nom: "La Roche-Bernard", codePostal: "56130", departement: "56", departementNom: "Morbihan", region: "53", regionNom: "Bretagne", lat: 47.5192, lng: -2.3010 },
  { nom: "Muzillac", codePostal: "56190", departement: "56", departementNom: "Morbihan", region: "53", regionNom: "Bretagne", lat: 47.5618, lng: -2.4879 },

  // Ille-et-Vilaine (35)
  { nom: "Rennes", codePostal: "35000", departement: "35", departementNom: "Ille-et-Vilaine", region: "53", regionNom: "Bretagne", lat: 48.1147, lng: -1.6794 },
  { nom: "Saint-Malo", codePostal: "35400", departement: "35", departementNom: "Ille-et-Vilaine", region: "53", regionNom: "Bretagne", lat: 48.6493, lng: -2.0261 },
  { nom: "Fougères", codePostal: "35300", departement: "35", departementNom: "Ille-et-Vilaine", region: "53", regionNom: "Bretagne", lat: 48.3524, lng: -1.1996 },
  { nom: "Vitré", codePostal: "35500", departement: "35", departementNom: "Ille-et-Vilaine", region: "53", regionNom: "Bretagne", lat: 48.1241, lng: -1.2117 },
  { nom: "Redon", codePostal: "35600", departement: "35", departementNom: "Ille-et-Vilaine", region: "53", regionNom: "Bretagne", lat: 47.6520, lng: -2.0836 },
  { nom: "Dinard", codePostal: "35800", departement: "35", departementNom: "Ille-et-Vilaine", region: "53", regionNom: "Bretagne", lat: 48.6325, lng: -2.0612 },
  { nom: "Dol-de-Bretagne", codePostal: "35120", departement: "35", departementNom: "Ille-et-Vilaine", region: "53", regionNom: "Bretagne", lat: 48.5522, lng: -1.7496 },

  // === NORMANDIE ===
  // Calvados (14)
  { nom: "Caen", codePostal: "14000", departement: "14", departementNom: "Calvados", region: "28", regionNom: "Normandie", lat: 49.1829, lng: -0.3707 },
  { nom: "Bayeux", codePostal: "14400", departement: "14", departementNom: "Calvados", region: "28", regionNom: "Normandie", lat: 49.2764, lng: -0.7026 },
  { nom: "Lisieux", codePostal: "14100", departement: "14", departementNom: "Calvados", region: "28", regionNom: "Normandie", lat: 49.1450, lng: 0.2270 },
  { nom: "Vire-Normandie", codePostal: "14500", departement: "14", departementNom: "Calvados", region: "28", regionNom: "Normandie", lat: 48.8385, lng: -0.8887 },
  { nom: "Falaise", codePostal: "14700", departement: "14", departementNom: "Calvados", region: "28", regionNom: "Normandie", lat: 48.8968, lng: -0.1977 },
  { nom: "Honfleur", codePostal: "14600", departement: "14", departementNom: "Calvados", region: "28", regionNom: "Normandie", lat: 49.4187, lng: 0.2330 },
  { nom: "Deauville", codePostal: "14800", departement: "14", departementNom: "Calvados", region: "28", regionNom: "Normandie", lat: 49.3538, lng: 0.0745 },
  { nom: "Cabourg", codePostal: "14390", departement: "14", departementNom: "Calvados", region: "28", regionNom: "Normandie", lat: 49.2975, lng: -0.1254 },
  { nom: "Condé-en-Normandie", codePostal: "14110", departement: "14", departementNom: "Calvados", region: "28", regionNom: "Normandie", lat: 48.8528, lng: -0.5466 },
  { nom: "Courseulles-sur-Mer", codePostal: "14470", departement: "14", departementNom: "Calvados", region: "28", regionNom: "Normandie", lat: 49.3354, lng: -0.4561 },
  { nom: "Arromanches-les-Bains", codePostal: "14117", departement: "14", departementNom: "Calvados", region: "28", regionNom: "Normandie", lat: 49.3424, lng: -0.6244 },
  { nom: "Port-en-Bessin-Huppain", codePostal: "14520", departement: "14", departementNom: "Calvados", region: "28", regionNom: "Normandie", lat: 49.3432, lng: -0.7571 },

  // Manche (50)
  { nom: "Cherbourg-en-Cotentin", codePostal: "50100", departement: "50", departementNom: "Manche", region: "28", regionNom: "Normandie", lat: 49.6333, lng: -1.6167 },
  { nom: "Saint-Lô", codePostal: "50000", departement: "50", departementNom: "Manche", region: "28", regionNom: "Normandie", lat: 49.1173, lng: -1.0900 },
  { nom: "Avranches", codePostal: "50300", departement: "50", departementNom: "Manche", region: "28", regionNom: "Normandie", lat: 48.6849, lng: -1.3570 },
  { nom: "Coutances", codePostal: "50200", departement: "50", departementNom: "Manche", region: "28", regionNom: "Normandie", lat: 49.0453, lng: -1.4441 },
  { nom: "Granville", codePostal: "50400", departement: "50", departementNom: "Manche", region: "28", regionNom: "Normandie", lat: 48.8368, lng: -1.5996 },
  { nom: "Valognes", codePostal: "50700", departement: "50", departementNom: "Manche", region: "28", regionNom: "Normandie", lat: 49.5078, lng: -1.4721 },
  { nom: "Mortain-Bocage", codePostal: "50140", departement: "50", departementNom: "Manche", region: "28", regionNom: "Normandie", lat: 48.6489, lng: -0.9390 },
  { nom: "Pontorson", codePostal: "50170", departement: "50", departementNom: "Manche", region: "28", regionNom: "Normandie", lat: 48.5571, lng: -1.5045 },

  // === OCCITANIE ===
  // Hérault (34)
  { nom: "Montpellier", codePostal: "34000", departement: "34", departementNom: "Hérault", region: "76", regionNom: "Occitanie", lat: 43.6109, lng: 3.8772 },
  { nom: "Sète", codePostal: "34200", departement: "34", departementNom: "Hérault", region: "76", regionNom: "Occitanie", lat: 43.4047, lng: 3.6961 },
  { nom: "Béziers", codePostal: "34500", departement: "34", departementNom: "Hérault", region: "76", regionNom: "Occitanie", lat: 43.3444, lng: 3.2150 },
  { nom: "Lodève", codePostal: "34700", departement: "34", departementNom: "Hérault", region: "76", regionNom: "Occitanie", lat: 43.7320, lng: 3.3190 },
  { nom: "Agde", codePostal: "34300", departement: "34", departementNom: "Hérault", region: "76", regionNom: "Occitanie", lat: 43.3108, lng: 3.4750 },
  { nom: "Pézenas", codePostal: "34120", departement: "34", departementNom: "Hérault", region: "76", regionNom: "Occitanie", lat: 43.4616, lng: 3.4234 },
  { nom: "Clermont-l'Hérault", codePostal: "34800", departement: "34", departementNom: "Hérault", region: "76", regionNom: "Occitanie", lat: 43.6282, lng: 3.4324 },
  { nom: "Lunel", codePostal: "34400", departement: "34", departementNom: "Hérault", region: "76", regionNom: "Occitanie", lat: 43.6762, lng: 4.1346 },
  { nom: "Frontignan", codePostal: "34110", departement: "34", departementNom: "Hérault", region: "76", regionNom: "Occitanie", lat: 43.4481, lng: 3.7551 },
  { nom: "Ganges", codePostal: "34190", departement: "34", departementNom: "Hérault", region: "76", regionNom: "Occitanie", lat: 43.9336, lng: 3.7069 },
  { nom: "Lattes", codePostal: "34970", departement: "34", departementNom: "Hérault", region: "76", regionNom: "Occitanie", lat: 43.5748, lng: 3.9022 },
  { nom: "Mèze", codePostal: "34140", departement: "34", departementNom: "Hérault", region: "76", regionNom: "Occitanie", lat: 43.4256, lng: 3.6048 },

  // Gard (30)
  { nom: "Nîmes", codePostal: "30000", departement: "30", departementNom: "Gard", region: "76", regionNom: "Occitanie", lat: 43.8367, lng: 4.3601 },
  { nom: "Alès", codePostal: "30100", departement: "30", departementNom: "Gard", region: "76", regionNom: "Occitanie", lat: 44.1271, lng: 4.0820 },
  { nom: "Uzès", codePostal: "30700", departement: "30", departementNom: "Gard", region: "76", regionNom: "Occitanie", lat: 44.0125, lng: 4.4193 },
  { nom: "Le Vigan", codePostal: "30120", departement: "30", departementNom: "Gard", region: "76", regionNom: "Occitanie", lat: 43.9928, lng: 3.6071 },
  { nom: "Beaucaire", codePostal: "30300", departement: "30", departementNom: "Gard", region: "76", regionNom: "Occitanie", lat: 43.8050, lng: 4.6437 },
  { nom: "Bagnols-sur-Cèze", codePostal: "30200", departement: "30", departementNom: "Gard", region: "76", regionNom: "Occitanie", lat: 44.1631, lng: 4.6160 },
  { nom: "Pont-Saint-Esprit", codePostal: "30130", departement: "30", departementNom: "Gard", region: "76", regionNom: "Occitanie", lat: 44.2560, lng: 4.6478 },

  // Haute-Garonne (31)
  { nom: "Toulouse", codePostal: "31000", departement: "31", departementNom: "Haute-Garonne", region: "76", regionNom: "Occitanie", lat: 43.6047, lng: 1.4442 },
  { nom: "Saint-Gaudens", codePostal: "31800", departement: "31", departementNom: "Haute-Garonne", region: "76", regionNom: "Occitanie", lat: 43.1066, lng: 0.7235 },
  { nom: "Muret", codePostal: "31600", departement: "31", departementNom: "Haute-Garonne", region: "76", regionNom: "Occitanie", lat: 43.4625, lng: 1.3261 },
  { nom: "Colomiers", codePostal: "31770", departement: "31", departementNom: "Haute-Garonne", region: "76", regionNom: "Occitanie", lat: 43.6093, lng: 1.3363 },
  { nom: "Blagnac", codePostal: "31700", departement: "31", departementNom: "Haute-Garonne", region: "76", regionNom: "Occitanie", lat: 43.6394, lng: 1.3912 },
  { nom: "Cugnaux", codePostal: "31270", departement: "31", departementNom: "Haute-Garonne", region: "76", regionNom: "Occitanie", lat: 43.5316, lng: 1.3456 },
  { nom: "Saint-Orens-de-Gameville", codePostal: "31650", departement: "31", departementNom: "Haute-Garonne", region: "76", regionNom: "Occitanie", lat: 43.5596, lng: 1.5269 },
  { nom: "Pamiers", codePostal: "09100", departement: "09", departementNom: "Ariège", region: "76", regionNom: "Occitanie", lat: 43.1173, lng: 1.6083 },

  // Ariège (09)
  { nom: "Foix", codePostal: "09000", departement: "09", departementNom: "Ariège", region: "76", regionNom: "Occitanie", lat: 42.9654, lng: 1.6067 },
  { nom: "Ax-les-Thermes", codePostal: "09110", departement: "09", departementNom: "Ariège", region: "76", regionNom: "Occitanie", lat: 42.7194, lng: 1.8388 },
  { nom: "Tarascon-sur-Ariège", codePostal: "09400", departement: "09", departementNom: "Ariège", region: "76", regionNom: "Occitanie", lat: 42.8444, lng: 1.5980 },
  { nom: "Mirepoix", codePostal: "09500", departement: "09", departementNom: "Ariège", region: "76", regionNom: "Occitanie", lat: 43.0880, lng: 1.8736 },
  { nom: "Saint-Girons", codePostal: "09200", departement: "09", departementNom: "Ariège", region: "76", regionNom: "Occitanie", lat: 42.9847, lng: 1.1448 },
  { nom: "Lavelanet", codePostal: "09300", departement: "09", departementNom: "Ariège", region: "76", regionNom: "Occitanie", lat: 42.9321, lng: 1.8454 },

  // === PAYS DE LA LOIRE ===
  // Loire-Atlantique (44)
  { nom: "Nantes", codePostal: "44000", departement: "44", departementNom: "Loire-Atlantique", region: "52", regionNom: "Pays de la Loire", lat: 47.2184, lng: -1.5536 },
  { nom: "Saint-Nazaire", codePostal: "44600", departement: "44", departementNom: "Loire-Atlantique", region: "52", regionNom: "Pays de la Loire", lat: 47.2736, lng: -2.2134 },
  { nom: "La Baule-Escoublac", codePostal: "44500", departement: "44", departementNom: "Loire-Atlantique", region: "52", regionNom: "Pays de la Loire", lat: 47.2886, lng: -2.3877 },
  { nom: "Ancenis-Saint-Géréon", codePostal: "44150", departement: "44", departementNom: "Loire-Atlantique", region: "52", regionNom: "Pays de la Loire", lat: 47.3659, lng: -1.1771 },
  { nom: "Pornichet", codePostal: "44380", departement: "44", departementNom: "Loire-Atlantique", region: "52", regionNom: "Pays de la Loire", lat: 47.2662, lng: -2.3403 },
  { nom: "Châteaubriant", codePostal: "44110", departement: "44", departementNom: "Loire-Atlantique", region: "52", regionNom: "Pays de la Loire", lat: 47.7174, lng: -1.3765 },
  { nom: "Guérande", codePostal: "44350", departement: "44", departementNom: "Loire-Atlantique", region: "52", regionNom: "Pays de la Loire", lat: 47.3282, lng: -2.4290 },
  { nom: "Machecoul-Saint-Même", codePostal: "44270", departement: "44", departementNom: "Loire-Atlantique", region: "52", regionNom: "Pays de la Loire", lat: 46.9918, lng: -1.8213 },

  // Vendée (85)
  { nom: "La Roche-sur-Yon", codePostal: "85000", departement: "85", departementNom: "Vendée", region: "52", regionNom: "Pays de la Loire", lat: 46.6702, lng: -1.4283 },
  { nom: "Les Sables-d'Olonne", codePostal: "85100", departement: "85", departementNom: "Vendée", region: "52", regionNom: "Pays de la Loire", lat: 46.4976, lng: -1.7820 },
  { nom: "Fontenay-le-Comte", codePostal: "85200", departement: "85", departementNom: "Vendée", region: "52", regionNom: "Pays de la Loire", lat: 46.4673, lng: -0.8095 },
  { nom: "Challans", codePostal: "85300", departement: "85", departementNom: "Vendée", region: "52", regionNom: "Pays de la Loire", lat: 46.8464, lng: -1.8767 },
  { nom: "Noirmoutier-en-l'Île", codePostal: "85330", departement: "85", departementNom: "Vendée", region: "52", regionNom: "Pays de la Loire", lat: 47.0000, lng: -2.2500 },
  { nom: "Saint-Jean-de-Monts", codePostal: "85160", departement: "85", departementNom: "Vendée", region: "52", regionNom: "Pays de la Loire", lat: 46.7941, lng: -2.0626 },
  { nom: "Luçon", codePostal: "85400", departement: "85", departementNom: "Vendée", region: "52", regionNom: "Pays de la Loire", lat: 46.4565, lng: -1.1637 },

  // Maine-et-Loire (49)
  { nom: "Angers", codePostal: "49000", departement: "49", departementNom: "Maine-et-Loire", region: "52", regionNom: "Pays de la Loire", lat: 47.4784, lng: -0.5632 },
  { nom: "Cholet", codePostal: "49300", departement: "49", departementNom: "Maine-et-Loire", region: "52", regionNom: "Pays de la Loire", lat: 47.0596, lng: -0.8779 },
  { nom: "Saumur", codePostal: "49400", departement: "49", departementNom: "Maine-et-Loire", region: "52", regionNom: "Pays de la Loire", lat: 47.2601, lng: -0.0784 },
  { nom: "Doué-en-Anjou", codePostal: "49700", departement: "49", departementNom: "Maine-et-Loire", region: "52", regionNom: "Pays de la Loire", lat: 47.1921, lng: -0.2807 },

  // Sarthe (72)
  { nom: "Le Mans", codePostal: "72000", departement: "72", departementNom: "Sarthe", region: "52", regionNom: "Pays de la Loire", lat: 47.9950, lng: 0.1966 },
  { nom: "La Flèche", codePostal: "72200", departement: "72", departementNom: "Sarthe", region: "52", regionNom: "Pays de la Loire", lat: 47.6985, lng: -0.0760 },
  { nom: "Mamers", codePostal: "72600", departement: "72", departementNom: "Sarthe", region: "52", regionNom: "Pays de la Loire", lat: 48.3507, lng: 0.3715 },

  // Mayenne (53)
  { nom: "Laval", codePostal: "53000", departement: "53", departementNom: "Mayenne", region: "52", regionNom: "Pays de la Loire", lat: 48.0733, lng: -0.7686 },
  { nom: "Mayenne", codePostal: "53100", departement: "53", departementNom: "Mayenne", region: "52", regionNom: "Pays de la Loire", lat: 48.3024, lng: -0.6127 },
  { nom: "Évron", codePostal: "53600", departement: "53", departementNom: "Mayenne", region: "52", regionNom: "Pays de la Loire", lat: 48.1563, lng: -0.3990 },

  // === BOURGOGNE-FRANCHE-COMTÉ ===
  // Côte-d'Or (21)
  { nom: "Dijon", codePostal: "21000", departement: "21", departementNom: "Côte-d'Or", region: "27", regionNom: "Bourgogne-Franche-Comté", lat: 47.3220, lng: 5.0415 },
  { nom: "Beaune", codePostal: "21200", departement: "21", departementNom: "Côte-d'Or", region: "27", regionNom: "Bourgogne-Franche-Comté", lat: 47.0261, lng: 4.8400 },
  { nom: "Nuits-Saint-Georges", codePostal: "21700", departement: "21", departementNom: "Côte-d'Or", region: "27", regionNom: "Bourgogne-Franche-Comté", lat: 47.1277, lng: 4.9453 },
  { nom: "Semur-en-Auxois", codePostal: "21140", departement: "21", departementNom: "Côte-d'Or", region: "27", regionNom: "Bourgogne-Franche-Comté", lat: 47.4843, lng: 4.3340 },
  { nom: "Montbard", codePostal: "21500", departement: "21", departementNom: "Côte-d'Or", region: "27", regionNom: "Bourgogne-Franche-Comté", lat: 47.6210, lng: 4.3376 },
  { nom: "Chatillon-sur-Seine", codePostal: "21400", departement: "21", departementNom: "Côte-d'Or", region: "27", regionNom: "Bourgogne-Franche-Comté", lat: 47.8584, lng: 4.5738 },
  { nom: "Auxonne", codePostal: "21130", departement: "21", departementNom: "Côte-d'Or", region: "27", regionNom: "Bourgogne-Franche-Comté", lat: 47.1937, lng: 5.3893 },

  // Saône-et-Loire (71)
  { nom: "Chalon-sur-Saône", codePostal: "71100", departement: "71", departementNom: "Saône-et-Loire", region: "27", regionNom: "Bourgogne-Franche-Comté", lat: 46.7804, lng: 4.8533 },
  { nom: "Mâcon", codePostal: "71000", departement: "71", departementNom: "Saône-et-Loire", region: "27", regionNom: "Bourgogne-Franche-Comté", lat: 46.3073, lng: 4.8284 },
  { nom: "Le Creusot", codePostal: "71200", departement: "71", departementNom: "Saône-et-Loire", region: "27", regionNom: "Bourgogne-Franche-Comté", lat: 46.8030, lng: 4.4261 },
  { nom: "Autun", codePostal: "71400", departement: "71", departementNom: "Saône-et-Loire", region: "27", regionNom: "Bourgogne-Franche-Comté", lat: 46.9503, lng: 4.2989 },
  { nom: "Paray-le-Monial", codePostal: "71600", departement: "71", departementNom: "Saône-et-Loire", region: "27", regionNom: "Bourgogne-Franche-Comté", lat: 46.4524, lng: 4.1188 },

  // Doubs (25)
  { nom: "Besançon", codePostal: "25000", departement: "25", departementNom: "Doubs", region: "27", regionNom: "Bourgogne-Franche-Comté", lat: 47.2380, lng: 6.0243 },
  { nom: "Pontarlier", codePostal: "25300", departement: "25", departementNom: "Doubs", region: "27", regionNom: "Bourgogne-Franche-Comté", lat: 46.9025, lng: 6.3547 },
  { nom: "Montbéliard", codePostal: "25200", departement: "25", departementNom: "Doubs", region: "27", regionNom: "Bourgogne-Franche-Comté", lat: 47.5094, lng: 6.7996 },

  // === AUVERGNE-RHÔNE-ALPES ===
  // Puy-de-Dôme (63)
  { nom: "Clermont-Ferrand", codePostal: "63000", departement: "63", departementNom: "Puy-de-Dôme", region: "84", regionNom: "Auvergne-Rhône-Alpes", lat: 45.7797, lng: 3.0863 },
  { nom: "Thiers", codePostal: "63300", departement: "63", departementNom: "Puy-de-Dôme", region: "84", regionNom: "Auvergne-Rhône-Alpes", lat: 45.8566, lng: 3.5441 },
  { nom: "Issoire", codePostal: "63500", departement: "63", departementNom: "Puy-de-Dôme", region: "84", regionNom: "Auvergne-Rhône-Alpes", lat: 45.5444, lng: 3.2480 },
  { nom: "Riom", codePostal: "63200", departement: "63", departementNom: "Puy-de-Dôme", region: "84", regionNom: "Auvergne-Rhône-Alpes", lat: 45.8944, lng: 3.1128 },
  { nom: "Vichy", codePostal: "03200", departement: "03", departementNom: "Allier", region: "84", regionNom: "Auvergne-Rhône-Alpes", lat: 46.1217, lng: 3.4260 },
  { nom: "Ambert", codePostal: "63600", departement: "63", departementNom: "Puy-de-Dôme", region: "84", regionNom: "Auvergne-Rhône-Alpes", lat: 45.5478, lng: 3.7432 },

  // Allier (03)
  { nom: "Moulins", codePostal: "03000", departement: "03", departementNom: "Allier", region: "84", regionNom: "Auvergne-Rhône-Alpes", lat: 46.5644, lng: 3.3321 },
  { nom: "Montluçon", codePostal: "03100", departement: "03", departementNom: "Allier", region: "84", regionNom: "Auvergne-Rhône-Alpes", lat: 46.3404, lng: 2.6039 },
  { nom: "Cusset", codePostal: "03300", departement: "03", departementNom: "Allier", region: "84", regionNom: "Auvergne-Rhône-Alpes", lat: 46.1341, lng: 3.4573 },

  // Isère (38)
  { nom: "Grenoble", codePostal: "38000", departement: "38", departementNom: "Isère", region: "84", regionNom: "Auvergne-Rhône-Alpes", lat: 45.1885, lng: 5.7245 },
  { nom: "Vienne", codePostal: "38200", departement: "38", departementNom: "Isère", region: "84", regionNom: "Auvergne-Rhône-Alpes", lat: 45.5240, lng: 4.8720 },
  { nom: "Voiron", codePostal: "38500", departement: "38", departementNom: "Isère", region: "84", regionNom: "Auvergne-Rhône-Alpes", lat: 45.3641, lng: 5.5888 },
  { nom: "Bourgoin-Jallieu", codePostal: "38300", departement: "38", departementNom: "Isère", region: "84", regionNom: "Auvergne-Rhône-Alpes", lat: 45.5879, lng: 5.2708 },

  // Rhône (69)
  { nom: "Lyon", codePostal: "69001", departement: "69", departementNom: "Rhône", region: "84", regionNom: "Auvergne-Rhône-Alpes", lat: 45.7640, lng: 4.8357 },
  { nom: "Villeurbanne", codePostal: "69100", departement: "69", departementNom: "Rhône", region: "84", regionNom: "Auvergne-Rhône-Alpes", lat: 45.7715, lng: 4.8796 },
  { nom: "Vénissieux", codePostal: "69200", departement: "69", departementNom: "Rhône", region: "84", regionNom: "Auvergne-Rhône-Alpes", lat: 45.6961, lng: 4.8862 },

  // === NOUVELLE-AQUITAINE ===
  // Gironde (33)
  { nom: "Bordeaux", codePostal: "33000", departement: "33", departementNom: "Gironde", region: "75", regionNom: "Nouvelle-Aquitaine", lat: 44.8378, lng: -0.5792 },
  { nom: "Libourne", codePostal: "33500", departement: "33", departementNom: "Gironde", region: "75", regionNom: "Nouvelle-Aquitaine", lat: 44.9190, lng: -0.2396 },
  { nom: "Langon", codePostal: "33210", departement: "33", departementNom: "Gironde", region: "75", regionNom: "Nouvelle-Aquitaine", lat: 44.5543, lng: -0.2469 },
  { nom: "Arcachon", codePostal: "33120", departement: "33", departementNom: "Gironde", region: "75", regionNom: "Nouvelle-Aquitaine", lat: 44.6577, lng: -1.1681 },
  { nom: "Mérignac", codePostal: "33700", departement: "33", departementNom: "Gironde", region: "75", regionNom: "Nouvelle-Aquitaine", lat: 44.8340, lng: -0.6450 },
  { nom: "Blaye", codePostal: "33390", departement: "33", departementNom: "Gironde", region: "75", regionNom: "Nouvelle-Aquitaine", lat: 45.1282, lng: -0.6642 },
  { nom: "Lesparre-Médoc", codePostal: "33340", departement: "33", departementNom: "Gironde", region: "75", regionNom: "Nouvelle-Aquitaine", lat: 45.3066, lng: -0.9364 },

  // Dordogne (24)
  { nom: "Périgueux", codePostal: "24000", departement: "24", departementNom: "Dordogne", region: "75", regionNom: "Nouvelle-Aquitaine", lat: 45.1850, lng: 0.7208 },
  { nom: "Bergerac", codePostal: "24100", departement: "24", departementNom: "Dordogne", region: "75", regionNom: "Nouvelle-Aquitaine", lat: 44.8523, lng: 0.4837 },
  { nom: "Sarlat-la-Canéda", codePostal: "24200", departement: "24", departementNom: "Dordogne", region: "75", regionNom: "Nouvelle-Aquitaine", lat: 44.8889, lng: 1.2178 },
  { nom: "Nontron", codePostal: "24300", departement: "24", departementNom: "Dordogne", region: "75", regionNom: "Nouvelle-Aquitaine", lat: 45.5305, lng: 0.6611 },

  // Charente (16)
  { nom: "Angoulême", codePostal: "16000", departement: "16", departementNom: "Charente", region: "75", regionNom: "Nouvelle-Aquitaine", lat: 45.6480, lng: 0.1560 },
  { nom: "Cognac", codePostal: "16100", departement: "16", departementNom: "Charente", region: "75", regionNom: "Nouvelle-Aquitaine", lat: 45.6959, lng: -0.3286 },
  { nom: "Confolens", codePostal: "16500", departement: "16", departementNom: "Charente", region: "75", regionNom: "Nouvelle-Aquitaine", lat: 46.0171, lng: 0.6719 },
];

async function main() {
  console.log(`Seeding ${communes.length} communes...`);
  
  await db.delete(communesTable);
  
  const chunkSize = 50;
  for (let i = 0; i < communes.length; i += chunkSize) {
    const chunk = communes.slice(i, i + chunkSize);
    await db.insert(communesTable).values(chunk);
    console.log(`Inserted ${Math.min(i + chunkSize, communes.length)}/${communes.length}`);
  }
  
  console.log("Seed complete!");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
