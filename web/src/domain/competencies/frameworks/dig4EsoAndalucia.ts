/**
 * Declarative competency framework definition for 4th-year ESO Digitalisation
 * in Andalusia, Spain (LOMLOE curriculum).
 */
import type { CompetencyFramework } from "../types";

/**
 * Competency framework: 4th-year ESO — Digitalisation (Andalusia).
 *
 * Includes strictly the specific competencies (`CE1`, `CE2`) and evaluation criteria
 * (`1.2`, `1.3`, `2.2`, `2.3`) that are actively practiced and evidenced inside
 * Terminales y Mazmorras across Easy (10 milestones) and Hard (25 milestones) modes.
 */
export const DIG_4ESO_ANDALUCIA_FRAMEWORK: CompetencyFramework = {
  id: "dig-4eso-andalucia",
  label: {
    es: "4º ESO Digitalización Andalucía",
    en: "4º ESO Digitalisation (Andalusia)",
    fr: "4º ESO Numérique (Andalousie)",
  },
  subtitle: {
    es: "Currículo de Digitalización 4º ESO (Andalucía) — Competencias específicas y criterios evaluados en esta práctica",
    en: "4º ESO Digitalisation curriculum (Andalusia) — Specific competencies and evaluation criteria assessed in this activity",
    fr: "Programme de Numérique 4º ESO (Andalousie) — Compétences spécifiques et critères d'évaluation couverts par cette activité",
  },
  competencies: [
    {
      code: "CE1",
      title: {
        es: "Competencia específica 1",
        en: "Specific Competency 1",
        fr: "Compétence spécifique 1",
      },
      description: {
        es: "1. Identificar y resolver problemas técnicos sencillos, conectar y configurar dispositivos a redes domésticas, aplicando los conocimientos de hardware y sistemas operativos, para gestionar de forma sostenible las herramientas e instalaciones informáticas y de comunicación de uso cotidiano.",
        en: "1. Identify and resolve simple technical problems, connect and configure devices on home networks, applying hardware and operating system knowledge to sustainably manage everyday computing and communication tools and setups.",
        fr: "1. Identifier et résoudre des problèmes techniques simples, connecter et configurer des appareils sur des réseaux domestiques en appliquant les connaissances matérielles et de systèmes d'exploitation pour gérer durablement les outils informatiques du quotidien.",
      },
      descriptors: ["STEM1", "STEM2", "CD4", "CD5", "CPSAA1", "CPSAA5", "CE3"],
    },
    {
      code: "CE2",
      title: {
        es: "Competencia específica 2",
        en: "Specific Competency 2",
        fr: "Compétence spécifique 2",
      },
      description: {
        es: "2. Configurar el entorno personal de aprendizaje, interactuando y aprovechando los recursos del ámbito digital, para optimizar y gestionar el aprendizaje permanente.",
        en: "2. Configure a personal learning environment, interacting with and making effective use of digital resources to optimise and manage lifelong learning.",
        fr: "2. Configurer son environnement personnel d'apprentissage en interagissant avec les ressources numériques et en les exploitant pour optimiser et gérer l'apprentissage tout au long de la vie.",
      },
      descriptors: ["CD1", "CD2", "CD3", "CPSAA1", "CPSAA4", "CPSAA5", "CE3"],
    },
  ],
  criteria: [
    {
      code: "1.2",
      competencyCode: "CE1",
      description: {
        es: "1.2. Instalar y mantener sistemas operativos, configurando sus características en función de sus necesidades personales, de forma sostenible.",
        en: "1.2. Install and maintain operating systems, configuring their features according to personal needs in a sustainable manner.",
        fr: "1.2. Installer et maintenir des systèmes d'exploitation en configurant leurs fonctionnalités selon ses besoins personnels, de manière durable.",
      },
      basicKnowledge: ["DIG.4.A.2."],
    },
    {
      code: "1.3",
      competencyCode: "CE1",
      description: {
        es: "1.3. Identificar y resolver problemas técnicos sencillos, analizando componentes y funciones de los dispositivos digitales, evaluando las soluciones de manera crítica y reformulando el procedimiento, en caso necesario, fomentando un consumo y reposición de los sistemas digitales y/o tecnológicos de manera sostenible y responsable.",
        en: "1.3. Identify and solve simple technical issues by analysing components and functions of digital devices, critically evaluating solutions and reformulating the procedure when needed, promoting sustainable and responsible use and replacement of digital systems.",
        fr: "1.3. Identifier et résoudre des problèmes techniques simples en analysant les composants et fonctions des dispositifs numériques, en évaluant les solutions de façon critique et en reformulant la procédure si nécessaire, de manière durable et responsable.",
      },
      basicKnowledge: ["DIG.4.A.1."],
    },
    {
      code: "2.2",
      competencyCode: "CE2",
      description: {
        es: "2.2. Buscar, seleccionar y archivar información en función de sus necesidades haciendo uso de las herramientas del entorno personal de aprendizaje con sentido crítico y siguiendo normas básicas de seguridad en la red.",
        en: "2.2. Search, select and archive information according to personal needs using personal learning environment tools critically and following basic online safety rules.",
        fr: "2.2. Rechercher, sélectionner et archiver des informations selon ses besoins à l'aide des outils de l'environnement personnel d'apprentissage, avec esprit critique et en respectant les règles de sécurité.",
      },
      basicKnowledge: ["DIG.4.B.1.", "DIG.4.C.2.", "DIG.4.C.3."],
    },
    {
      code: "2.3",
      competencyCode: "CE2",
      description: {
        es: "2.3. Crear, programar, integrar y reelaborar contenidos digitales de forma individual o colectiva, seleccionando las herramientas más apropiadas para generar nuevo conocimiento y contenidos digitales de manera creativa, respetando los derechos de autor y licencias de uso.",
        en: "2.3. Create, program, integrate and rework digital content individually or collaboratively, selecting the most appropriate tools to generate new knowledge creatively while respecting copyright and usage licences.",
        fr: "2.3. Créer, programmer, intégrer et retravailler des contenus numériques individuellement ou collectivement, en choisissant les outils les plus adaptés pour produire de nouvelles connaissances dans le respect des droits d'auteur et licences.",
      },
      basicKnowledge: ["DIG.4.B.2.", "DIG.4.B.4.", "DIG.4.D.1."],
    },
  ],
  milestoneCriteriaMap: {
    easy: {
      easy_trampa: ["1.2", "1.3"],
      easy_refugio: ["1.2", "2.2"],
      easy_sala_vacia: ["1.2"],
      easy_cofre: ["1.3"],
      easy_cuadro: ["1.2", "2.2"],
      easy_llave: ["1.2", "2.2"],
      easy_secreto: ["1.2", "2.2"],
      easy_clave: ["2.2", "2.3"],
      easy_firma: ["2.3"],
      easy_guardian: ["1.3"],
    },
    hard: {
      loot_armeria: ["1.2", "2.2"],
      mural: ["1.2", "2.2"],
      bombas: ["1.3", "2.2"],
      capilla: ["1.2", "2.2"],
      estatua: ["1.3"],
      portal_camara: ["1.2"],
      harapos: ["1.2"],
      pinguino: ["1.2", "1.3"],
      monstruo: ["1.3"],
      loot_aviario: ["1.2", "2.2"],
      firma_biblioteca: ["2.3"],
      boveda: ["1.2", "2.2"],
      vidrio: ["1.3"],
      orbes: ["1.2", "2.3"],
      pocion: ["1.2", "2.2"],
      loot_fortaleza: ["1.2", "2.2"],
      firma_laboratorio: ["2.3"],
      nota: ["1.2", "2.2"],
      portal_grieta: ["1.2"],
      armadura: ["1.2", "1.3"],
      tambor: ["1.2", "1.3"],
      foso: ["1.3"],
      firma_foso: ["2.3"],
      loot_aguja: ["1.2", "2.2"],
      robot: ["1.2", "1.3", "2.3"],
    },
  },
};
