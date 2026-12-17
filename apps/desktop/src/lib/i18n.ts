// Halo's own words in English or French. The English text is the key, so a phrase without a
// translation simply stays in English. `{name}` marks a value filled in by `t`.
import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";

export type Language = "en" | "fr";
export const LANGUAGES: { code: Language; label: string }[] = [
  { code: "en", label: "English" },
  { code: "fr", label: "Français" },
];

let current: Language = "en";

export function setLanguage(language: string | null | undefined): Language {
  current = language === "fr" ? "fr" : "en";
  if (typeof document !== "undefined") document.documentElement.lang = current;
  return current;
}

export const getLanguage = (): Language => current;

export function t(text: string, values: Record<string, string | number> = {}): string {
  const phrase = current === "fr" ? (FR[text] ?? text) : text;
  return phrase.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));
}

/** For the overlay and the tile, which are separate windows: follow the chosen language. */
export function useLanguage(): Language {
  const [language, set] = useState(current);
  useEffect(() => {
    void invoke<{ language?: string }>("get_settings")
      .then((s) => set(setLanguage(s.language)))
      .catch(() => {});
    const off = listen<string>("language", ({ payload }) => set(setLanguage(payload)));
    return () => void off.then((f) => f());
  }, []);
  return language;
}

export const FR: Record<string, string> = {
  // The bar
  "to ask": "pour demander",
  "Hold": "Maintenez",
  "Starting up…": "Démarrage…",
  "Speak, or circle something, then let go": "Parlez ou entourez quelque chose, puis relâchez",
  "Circle something, then let go": "Entourez quelque chose, puis relâchez",
  "Looking": "Je regarde",
  "Ask about the text you selected": "Posez une question sur le texte sélectionné",
  "Ask about what you circled": "Posez une question sur ce que vous avez entouré",
  "What would you like to know?": "Que voulez-vous savoir ?",
  "Thinking": "Je réfléchis",
  "Done": "Terminé",
  "Something went wrong": "Un problème est survenu",
  "Lost the connection to the backend.": "La connexion avec le moteur de Halo a été perdue.",
  "I've outlined it in green. Click it, and I'll look at your screen again.":
    "Je l'ai entouré en vert. Cliquez dessus, et je regarderai à nouveau votre écran.",
  "Looking at your screen again": "Je regarde à nouveau votre écran",
  "Step {n}": "Étape {n}",
  "All done": "C'est fait",
  "I did it →": "C'est fait →",
  "Look at number {n} on your screen.": "Regardez le numéro {n} sur votre écran.",
  "I'm drawing it on the board.": "Je le dessine au tableau.",
  "I didn't catch that. Type your question instead.": "Je n'ai pas compris. Écrivez plutôt votre question.",
  "Step {n} of {total}": "Étape {n} sur {total}",
  "You asked: “{q}”": "Vous avez demandé : « {q} »",
  "Next step →": "Étape suivante →",
  "Hide steps": "Masquer les étapes",
  "Show all": "Tout afficher",
  "Repeat": "Répéter",
  "Say it again": "Le redire",
  "Simpler": "Plus simple",
  "Explain it more simply": "L'expliquer plus simplement",
  "What would you like to know about it?": "Que voulez-vous savoir à ce sujet ?",
  "Ask about your screen…": "Posez une question sur votre écran…",
  "Your question": "Votre question",
  "Ask": "Demander",
  "I'll use where your pointer was as a hint for \"this\".": "Je me sers de la position de votre souris pour comprendre « ceci ».",
  "Close": "Fermer",
  "Bring the bar back": "Faire revenir la barre",
  "Drag to move, or off the screen to tuck away": "Faites glisser pour déplacer, ou hors de l'écran pour ranger",
  "Drag to move": "Faire glisser pour déplacer",
  "Replay": "Rejouer",
  "Play the explanation again": "Rejouer l'explication",
  "Resume": "Reprendre",
  "Pause": "Pause",
  "Go on": "Continuer",
  "Settings": "Réglages",
  "Stop": "Arrêter",
  "Explaining": "Explication",
  "Waiting for the backend to start.": "En attente du démarrage de Halo.",
  "Make sure Ollama is running.": "Vérifiez qu'Ollama est lancé.",
  "Want to ask about one exact thing? While you hold the keys, draw a quick loop around it.":
    "Une question sur un élément précis ? Pendant que vous maintenez les touches, entourez-le d'un trait.",
  "Got it": "Compris",

  // Overlay and tile
  "Ask about this…": "Posez votre question…",
  "Your question about what you circled": "Votre question sur ce que vous avez entouré",
  "Explain": "Expliquer",
  "Ask…": "Demander…",

  // Settings
  "Talk key": "Touche pour parler",
  "Hold it, ask, then let go.": "Maintenez-la, posez votre question, puis relâchez.",
  "Press the new keys together… (Esc to cancel)": "Appuyez ensemble sur les nouvelles touches… (Échap pour annuler)",
  "Cancel": "Annuler",
  "Change key": "Changer de touche",
  "Reset": "Rétablir",
  "Or pick one:": "Ou choisissez :",
  "Use {key}": "Utiliser {key}",
  "Saved. Hold {keys} to ask.": "Enregistré. Maintenez {keys} pour demander.",
  "Explain / Ask tile on selected text": "Bouton Expliquer / Demander sur le texte sélectionné",
  "Listen while I hold the key": "Écouter pendant que je maintiens la touche",
  "Read answers aloud": "Lire les réponses à voix haute",
  "Your voice is turned into text on this computer. If nothing is said, you can type instead.":
    "Votre voix est transcrite sur cet ordinateur. Si vous ne dites rien, vous pouvez écrire.",
  "Quit Halo": "Quitter Halo",
  "Language": "Langue",
  "Answers": "Réponses",
  "Answers from": "Réponses de",
  "this computer": "cet ordinateur",
  "Change": "Modifier",

  // Who answers
  "On this computer": "Sur cet ordinateur",
  "Free and private. Nothing leaves your computer.": "Gratuit et privé. Rien ne quitte votre ordinateur.",
  "Anthropic's models. Paid by your own key.": "Les modèles d'Anthropic. Payés avec votre propre clé.",
  "GPT models. Paid by your own key.": "Les modèles GPT. Payés avec votre propre clé.",
  "Google's models. Paid by your own key.": "Les modèles de Google. Payés avec votre propre clé.",
  "Who answers": "Qui répond",
  "In use": "Utilisé",
  "Key saved": "Clé enregistrée",
  "Free": "Gratuit",
  "Paste your {name} API key": "Collez votre clé API {name}",
  "{name} API key": "Clé API {name}",
  "Save": "Enregistrer",
  "Make one at": "Créez-en une sur",
  "Your key is kept in this computer's keychain.": "Votre clé est gardée dans le trousseau de cet ordinateur.",
  "Model (empty for the default)": "Modèle (vide pour celui par défaut)",
  "Model name": "Nom du modèle",
  "Use {name}": "Utiliser {name}",
  "Save model": "Enregistrer le modèle",
  "Choose model": "Choisir le modèle",
  "Remove key": "Supprimer la clé",
  "Use the free local model": "Utiliser le modèle local gratuit",
  "When you ask, your question and a screenshot go to {name}. Your voice is still turned into text on this computer.":
    "Quand vous demandez, votre question et une capture d'écran sont envoyées à {name}. Votre voix reste transcrite sur cet ordinateur.",
  "Switching…": "Changement…",
  "Checking the key…": "Vérification de la clé…",
  "That didn't work.": "Ça n'a pas marché.",
  "The model on this computer": "Le modèle sur cet ordinateur",
  "{name} answers from now on.": "{name} répond désormais.",
  "Saved. It takes effect once Halo is connected.": "Enregistré. Ce sera actif une fois Halo connecté.",
  "Key removed from this computer.": "Clé supprimée de cet ordinateur.",
  "Paste just the key, without spaces.": "Collez seulement la clé, sans espaces.",
  "This looks like a key for {name}.": "Cela ressemble à une clé {name}.",
  "{name} keys usually start with {prefix}": "Les clés {name} commencent d'habitude par {prefix}",

  // Welcome
  "Welcome to Halo": "Bienvenue dans Halo",
  "Hi, I'm Orbit 👋": "Bonjour, je suis Orbit 👋",
  "I live in Halo, up here at the edge of your screen. When something on your screen is confusing, ask me: I explain it out loud, sketch it on a whiteboard, or point at where to click.":
    "J'habite Halo, ici au bord de votre écran. Quand quelque chose vous échappe à l'écran, demandez-moi : je l'explique à voix haute, je le dessine au tableau ou je vous montre où cliquer.",
  "I only look when you ask, and I never click or type for you.":
    "Je ne regarde que quand vous me le demandez, et je ne clique ni n'écris jamais à votre place.",
  "Which language should I speak?": "Dans quelle langue dois-je parler ?",
  "Hold the talk key to ask": "Maintenez la touche pour demander",
  "Hold {keys}, say your question, then let go. If you'd rather not speak, let go and type it.":
    "Maintenez {keys}, dites votre question, puis relâchez. Si vous préférez ne pas parler, relâchez et écrivez-la.",
  "To ask about one exact thing, draw a quick loop around it while you hold the keys.":
    "Pour un élément précis, entourez-le d'un trait pendant que vous maintenez les touches.",
  "Esc stops me at any time. You can change the key in settings.":
    "Échap m'arrête à tout moment. Vous pouvez changer la touche dans les réglages.",
  "Where answers come from": "D'où viennent les réponses",
  "I think on this computer, for free, with Ollama. Nothing you ask leaves your computer.":
    "Je réfléchis sur cet ordinateur, gratuitement, avec Ollama. Rien de ce que vous demandez ne quitte votre ordinateur.",
  "If you have a Claude, OpenAI or Gemini API key, you can add it for quicker, sharper answers. This is optional, and you can do it later in settings.":
    "Si vous avez une clé API Claude, OpenAI ou Gemini, vous pouvez l'ajouter pour des réponses plus rapides et plus fines. C'est facultatif, et possible plus tard dans les réglages.",
  "Page {n} of {total}": "Page {n} sur {total}",
  "Add a key": "Ajouter une clé",
  "Skip": "Passer",
  "Next": "Suivant",
  "Start": "Commencer",

  // Running notes
  "Notes": "Notes",
  "Note": "Note",
  "Notes from Halo": "Notes de Halo",
  "What we went through today. Gone when Halo quits, unless you save them.":
    "Ce que nous avons vu aujourd'hui. Effacées quand Halo se ferme, sauf si vous les enregistrez.",
  "Guided steps": "Étapes guidées",
  "Explanation": "Explication",
  "On the board": "Au tableau",
  "Save as Markdown": "Enregistrer en Markdown",
  "Copy": "Copier",
  "Copied as Markdown.": "Copiées en Markdown.",
  "Couldn't copy. Try Save instead.": "Impossible de copier. Essayez plutôt Enregistrer.",
  "Saved to {path}": "Enregistrées dans {path}",
  "Clear": "Effacer",
  "Clear all": "Tout effacer",
  "Keep": "Garder",
};
