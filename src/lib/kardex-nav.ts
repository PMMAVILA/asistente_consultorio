/** Producto que debe abrir el Kardex al llegar desde Inventario (se guarda en memoria durante la navegación). */
let pendiente = "";
export const kardexAbrir = (id: string) => { pendiente = id; };
export const kardexTomar = () => { const id = pendiente; pendiente = ""; return id; };
