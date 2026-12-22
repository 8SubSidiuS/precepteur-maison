'use client';

import { createContext, useContext } from 'react';

/**
 * Où l'outil est-il ouvert ? Dans la boîte à outils, il montre la solution d'un calcul (en deux temps) et le Permis PC.
 * Ouvert par-dessus un devoir, il aide à faire l'exercice : ni solution toute faite, ni lien qui emmène ailleurs.
 */
const ToolInHomework = createContext(false);
export const ToolInHomeworkProvider = ToolInHomework.Provider;
export const useToolInHomework = () => useContext(ToolInHomework);
