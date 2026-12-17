import styles from './panel.module.css'

export const C = (k: string): string => styles[k] ?? k
