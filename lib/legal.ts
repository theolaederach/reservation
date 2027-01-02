import { COMMENT_KEPT_MONTHS, DOCUMENT_KEPT_YEARS } from "./db/cleanup.ts";
import { FARM } from "./farm.ts";
import { ACCEPTED_KEPT_MONTHS, PENDING_KEPT_MONTHS, REJECTED_KEPT_MONTHS } from "./stages/retention.ts";
import { VALIDITY_YEARS } from "./vouchers/purchase.ts";

export type LegalBlock =
  | { kind: "text"; text: string }
  | { kind: "list"; items: string[] }
  | { kind: "table"; head: string[]; rows: string[][] };

// The id is the anchor of the section in the page
export type LegalSection = { id: string; title: string; blocks: LegalBlock[] };

export const LEGAL_UPDATED_ON = "2027-01-02";

export const TERMS: LegalSection[] = [
  {
    id: "terms-1", title: "Exploitant",
    blocks: [
      { kind: "text", text: `Ferme les Biolles, ${FARM.owner}` },
      { kind: "text", text: `${FARM.street}, ${FARM.cityLabel}, Suisse` },
      { kind: "text", text: `${FARM.email}, ${FARM.phone}` },
    ],
  },
  {
    id: "terms-2", title: "Réservation",
    blocks: [
      { kind: "list", items: [
        "La réservation se fait en ligne, au moins 12 heures avant l'activité. Les écoles et les groupes d'enfants réservent au moins 7 jours avant.",
        "Le créneau choisi est bloqué pendant 15 minutes, le temps de vérifier l'adresse courriel et de lancer le paiement.",
        "La réservation est confirmée dès que le paiement est validé. Une confirmation est envoyée par courriel.",
        "Pour un groupe dès 21 personnes ou un événement spécial, il faut contacter la ferme. Les écoles et les groupes d'enfants réservent en ligne jusqu'à 30 enfants, voir le point 11.",
      ] },
    ],
  },
  {
    id: "terms-3", title: "Prix et paiement",
    blocks: [
      { kind: "list", items: [
        "Les prix sont indiqués en francs suisses (CHF). Le total est affiché avant le paiement.",
        "La ferme n'est pas assujettie à la TVA. Aucune TVA n'est facturée.",
        "Le montant complet est payé en ligne, par l'intermédiaire de Mollie. Les écoles et les groupes d'enfants paient sur facture, voir le point 11.",
      ] },
    ],
  },
  {
    id: "terms-4", title: "Nombre de participants",
    blocks: [
      { kind: "list", items: [
        "Les adultes comptent dans la taille du groupe, car ils participent aussi à l'activité. Les enfants de moins de 1 an ne sont pas comptés.",
        "Pour les balades équestres et les anniversaires, 2 adultes sont compris dans le forfait. Les adultes supplémentaires paient le supplément affiché.",
        "Pour les balades équestres, la ferme s'occupe d'un enfant et chaque autre enfant doit être accompagné d'un adulte, qui tient le poney ou le cheval. Selon l'âge et le nombre des enfants, ils montent à tour de rôle.",
        "Le nombre annoncé doit être exact.",
      ] },
    ],
  },
  {
    id: "terms-5", title: "Déplacement par le client",
    blocks: [
      { kind: "list", items: [
        "Le client peut déplacer sa réservation une fois, jusqu'à 4 heures avant l'activité. La nouvelle date doit être à au moins 12 heures.",
        "L'activité, la durée et le groupe restent identiques. Pour une réservation faite avec un bon, voir le point 10.",
        "Le site ne propose pas de remboursement automatique. Toute demande doit être adressée à la ferme.",
      ] },
    ],
  },
  {
    id: "terms-6", title: "Absence ou empêchement tardif",
    blocks: [
      { kind: "text", text: "À moins de 4 heures de l'activité, ou en cas d'absence, le montant payé reste dû. La ferme peut accorder une exception." },
    ],
  },
  {
    id: "terms-7", title: "Annulation par la ferme",
    blocks: [
      { kind: "list", items: [
        "Si la ferme doit annuler, par exemple à cause de la météo ou d'une maladie, elle prévient le client par courriel.",
        "Le client peut choisir une nouvelle date pendant 12 mois. Ce report ne compte pas comme son déplacement.",
        "S'il préfère un remboursement, il contacte la ferme.",
      ] },
    ],
  },
  {
    id: "terms-8", title: "Sécurité",
    blocks: [
      { kind: "list", items: [
        "Des chaussures fermées et des vêtements adaptés à la météo sont obligatoires.",
        "Les participants respectent les consignes de la ferme et les animaux.",
        "Les enfants restent sous la responsabilité des adultes qui les accompagnent.",
        "Chaque participant doit être couvert par une assurance accident.",
      ] },
    ],
  },
  {
    id: "terms-9", title: "Droit applicable",
    blocks: [
      { kind: "text", text: "Le droit suisse s'applique. Les fors impératifs prévus par la loi sont réservés." },
    ],
  },
  {
    id: "bons", title: "Bons",
    blocks: [
      { kind: "list", items: [
        `Un bon est valable ${VALIDITY_YEARS} ans dès son achat. L'activité doit avoir lieu avant cette échéance.`,
        "Un bon s'utilise en une seule fois, pour une seule réservation. Si l'activité choisie coûte moins que le bon, la différence n'est pas rendue.",
        "Il est possible d'ajouter des personnes ou du temps lors de la réservation, en payant la différence.",
        "Les bons ne sont pas remboursés.",
        "L'activité peut être changée jusqu'au jour même, si la nouvelle activité a la même valeur que le bon et selon les disponibilités. Il faut prévenir la ferme avant la visite, par courriel ou par message.",
        "Le code donne droit au bon : la première personne qui le saisit peut l'utiliser.",
      ] },
    ],
  },
  {
    id: "groupes", title: "Écoles, garderies et autres groupes d'enfants",
    blocks: [
      { kind: "list", items: [
        "La réservation est confirmée sans paiement. La facture est envoyée par courriel et payable au plus tard 30 jours après l'activité.",
        "Une école peut demander le soutien de L'école à la ferme lors de la réservation. Si la ferme l'accepte, la classe paie le prix réduit affiché. Sinon, elle paie le prix habituel. La facture est envoyée après cette réponse.",
        "Les accompagnants participent gratuitement. Il en faut au moins 1 pour 8 enfants pour les garderies, activités parascolaires et passeports vacances.",
        "Si le nombre d'enfants change, l'établissement prévient la ferme, qui envoie une facture corrigée. Le minimum par groupe reste dû.",
        "Le déplacement et l'annulation se font auprès de la ferme. L'annulation est gratuite jusqu'à 7 jours avant la visite. Ensuite, la facture peut rester due.",
        "En cas de mauvais temps, la ferme et l'établissement choisissent ensemble de maintenir, d'adapter ou de reporter la visite.",
        "Les bons ne sont pas acceptés.",
      ] },
    ],
  },
];

export const PRIVACY: LegalSection[] = [
  {
    id: "privacy-1", title: "Responsable du traitement",
    blocks: [
      { kind: "text", text: "Ferme les Biolles, à l'adresse indiquée ci-dessus." },
    ],
  },
  {
    id: "privacy-2", title: "Données collectées",
    blocks: [
      { kind: "table", head: ["Données", "Utilisation"], rows: [
        ["Nom, courriel, téléphone", "Gérer la réservation et contacter le client"],
        ["Activité, date, nombre de personnes et tranches d'âge", "Préparer l'activité et calculer le prix"],
        ["Date et heure d'arrivée à la ferme, enregistrées au contrôle du billet", "Vérifier qu'un billet n'est utilisé qu'une fois"],
        ["Commentaire facultatif", "Adapter l'activité"],
        ["École ou garderie : établissement, adresse de facturation, référence et degrés", "Préparer la visite et établir la facture"],
        ["Soutien de L'école à la ferme : feuille de préparation, décompte, remarques, évaluation et signatures", "Préparer la visite et justifier le soutien"],
        ["Bon : acheteur, code, contenu, message au bénéficiaire et remarque facultatifs", "Créer, envoyer et utiliser le bon"],
        ["Cartons d'invitation : prénom de l'enfant fêté, et facultativement âge, message, date limite et téléphone de réponse", "Créer le PDF à imprimer. Ces données ne sont pas conservées"],
        ["État et référence du paiement", "Confirmer, comptabiliser ou rembourser"],
        ["Données de connexion et journaux techniques", "Sécuriser le site"],
        ["Administrateurs du site : courriel et mot de passe chiffré de manière irréversible", "Protéger l'accès à l'administration"],
        ["Inscription à la newsletter, facultative", "Envoyer des nouvelles de la ferme"],
        ["Candidature de stage : identité, naissance, adresse, nationalité, langue, situation, réponses, dates et CV facultatif", "Examiner la candidature et contacter le candidat"],
        ["Liste des personnes refusées : nom, courriel ou téléphone, et motif facultatif", "Refuser une réservation ou une candidature"],
      ] },
      { kind: "text", text: "Le client ne doit indiquer dans le commentaire que les informations de santé nécessaires à l'accueil des participants." },
      { kind: "text", text: "La ferme ne reçoit ni n'enregistre les numéros complets des cartes bancaires. Le paiement est traité par Mollie." },
    ],
  },
  {
    id: "privacy-3", title: "Prestataires",
    blocks: [
      { kind: "list", items: [
        "Infomaniak (Suisse) : hébergement, base de données, courriels et agenda de la ferme. Les candidatures de stage et les CV y sont aussi conservés. Seule la ferme les consulte.",
        "Mollie (Pays-Bas) : paiements et remboursements.",
      ] },
      { kind: "text", text: "Les données ne sont pas vendues." },
    ],
  },
  {
    id: "privacy-4", title: "Durée de conservation",
    blocks: [
      { kind: "table", head: ["Données", "Durée"], rows: [
        ["Réservations, factures et pièces comptables", "10 ans"],
        ["Feuilles de L'école à la ferme, avec la version signée", `${DOCUMENT_KEPT_YEARS} ans après la visite`],
        ["Bons payés", "10 ans"],
        ["Réservations et bons non payés", "30 jours"],
        ["Codes de connexion (valables 10 minutes)", "1 heure"],
        ["Empreinte de l'adresse IP et des essais de connexion, contre les abus", "24 heures"],
        ["Comptes des administrateurs", "Jusqu'à leur suppression"],
        ["Candidature de stage refusée, avec son CV", `${REJECTED_KEPT_MONTHS} mois après le refus`],
        ["Candidature de stage sans réponse, avec son CV", `${PENDING_KEPT_MONTHS} mois après la fin de la période demandée`],
        ["Candidature de stage acceptée, avec son CV", `${ACCEPTED_KEPT_MONTHS} mois après la fin du stage`],
        ["Commentaires", `${COMMENT_KEPT_MONTHS} mois après l'activité`],
        ["Liste des personnes refusées", "Jusqu'au retrait par la ferme"],
        ["Newsletter", "Jusqu'à la désinscription"],
      ] },
    ],
  },
  {
    id: "privacy-5", title: "Cookies",
    blocks: [
      { kind: "text", text: "Le site utilise uniquement les cookies nécessaires à la connexion et à la réservation. Il n'utilise ni publicité ni suivi statistique." },
    ],
  },
  {
    id: "privacy-6", title: "Droits",
    blocks: [
      { kind: "text", text: `Chacun peut demander l'accès à ses données, leur correction ou leur suppression, dans les limites des obligations légales de conservation. La demande se fait à ${FARM.email}. Il est aussi possible de s'adresser au Préposé fédéral à la protection des données et à la transparence (PFPDT).` },
    ],
  },
  {
    id: "privacy-7", title: "Newsletter",
    blocks: [
      { kind: "text", text: "L'inscription est facultative et séparée de l'acceptation des conditions. Elle se fait lors d'une réservation ou sur la page /newsletter, après vérification de l'adresse par un code. Elle peut être retirée à tout moment, sur cette page ou par le lien présent dans chaque envoi." },
    ],
  },
];
