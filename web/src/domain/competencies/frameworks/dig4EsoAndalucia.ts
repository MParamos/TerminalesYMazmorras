import type { CompetencyFramework } from "../types";

/**
 * Marco competencial: 4º ESO — Digitalización (Andalucía).
 *
 * Incluye exclusivamente las competencias específicas (CE1, CE2) y criterios de evaluación
 * (1.2, 1.3, 2.2, 2.3) efectivamente trabajados y evidenciables en Terminales y Mazmorras.
 */
export const DIG_4ESO_ANDALUCIA_FRAMEWORK: CompetencyFramework = {
  id: "dig-4eso-andalucia",
  label: "4º ESO Digitalización Andalucía",
  subtitle: "Currículo de Digitalización 4º ESO (Andalucía) — Competencias específicas y criterios evaluados en esta práctica",
  competencies: [
    {
      code: "CE1",
      title: "Competencia específica 1",
      description:
        "1. Identificar y resolver problemas técnicos sencillos, conectar y configurar dispositivos a redes domésticas, aplicando los conocimientos de hardware y sistemas operativos, para gestionar de forma sostenible las herramientas e instalaciones informáticas y de comunicación de uso cotidiano.",
      descriptors: ["STEM1", "STEM2", "CD4", "CD5", "CPSAA1", "CPSAA5", "CE3"],
    },
    {
      code: "CE2",
      title: "Competencia específica 2",
      description:
        "2. Configurar el entorno personal de aprendizaje, interactuando y aprovechando los recursos del ámbito digital, para optimizar y gestionar el aprendizaje permanente.",
      descriptors: ["CD1", "CD2", "CD3", "CPSAA1", "CPSAA4", "CPSAA5", "CE3"],
    },
  ],
  criteria: [
    {
      code: "1.2",
      competencyCode: "CE1",
      description:
        "1.2. Instalar y mantener sistemas operativos, configurando sus características en función de sus necesidades personales, de forma sostenible.",
      basicKnowledge: ["DIG.4.A.2."],
    },
    {
      code: "1.3",
      competencyCode: "CE1",
      description:
        "1.3. Identificar y resolver problemas técnicos sencillos, analizando componentes y funciones de los dispositivos digitales, evaluando las soluciones de manera crítica y reformulando el procedimiento, en caso necesario, fomentando un consumo y reposición de los sistemas digitales y/o tecnológicos de manera sostenible y responsable.",
      basicKnowledge: ["DIG.4.A.1."],
    },
    {
      code: "2.2",
      competencyCode: "CE2",
      description:
        "2.2. Buscar, seleccionar y archivar información en función de sus necesidades haciendo uso de las herramientas del entorno personal de aprendizaje con sentido crítico y siguiendo normas básicas de seguridad en la red.",
      basicKnowledge: ["DIG.4.B.1.", "DIG.4.C.2.", "DIG.4.C.3."],
    },
    {
      code: "2.3",
      competencyCode: "CE2",
      description:
        "2.3. Crear, programar, integrar y reelaborar contenidos digitales de forma individual o colectiva, seleccionando las herramientas más apropiadas para generar nuevo conocimiento y contenidos digitales de manera creativa, respetando los derechos de autor y licencias de uso.",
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
