'use strict';
const status = document.getElementById('reviewStatus');
if (status) { status.textContent = 'Öffentliche Bewertungen sind in dieser geschützten Online-Testversion deaktiviert.'; status.hidden=false; }
const content = document.getElementById('reviewContent');
if (content) content.hidden=true;
