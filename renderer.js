document.addEventListener('DOMContentLoaded', () => {
  const buttons = document.querySelectorAll('.nav-btn');
  const panels = document.querySelectorAll('.panel');

  buttons.forEach(button => {
    button.addEventListener('click', () => {
      const targetId = button.getAttribute('data-target');

      // Reset status tombol & panel
      buttons.forEach(btn => btn.classList.remove('active'));
      panels.forEach(panel => panel.classList.remove('active'));

      // Aktifkan tombol & panel yang dipilih
      button.classList.add('active');
      document.getElementById(targetId).classList.add('active');
    });
  });
});