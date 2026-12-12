// "Todo lo que puedes hacer": al tocar una funcionalidad se abre su explicación
// y, en ordenador, el móvil de al lado enseña su captura.
document.querySelectorAll('.funciones-lista button').forEach((boton) => {
  boton.addEventListener('click', () => {
    document.querySelectorAll('.funciones-lista button').forEach((otro) => {
      const es = otro === boton;
      otro.setAttribute('aria-expanded', String(es));
      otro.parentElement.classList.toggle('activa', es);
      document.getElementById(otro.dataset.captura).hidden = !es;
    });
  });
});
