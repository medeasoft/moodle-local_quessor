// This file is part of Moodle - http://moodle.org/.
// @copyright 2026 Medeasoft
// @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
// @package local_quessor

define([], function() {
    return {
        /** Keep the loading state visible while Moodle prepares the next page. */
        init: function(formid, loadingid, autosubmit) {
            const form = document.getElementById(formid);
            const loading = document.getElementById(loadingid);
            if (!form || !loading) {
                return;
            }

            const submit = function() {
                if (form.dataset.submitted === '1') {
                    return;
                }
                form.dataset.submitted = '1';
                const hide = document.getElementById(form.dataset.loadingHide || '');
                if (hide) {
                    hide.classList.add('d-none');
                }
                loading.classList.remove('d-none');
                const button = form.querySelector('button[type="submit"]');
                if (button) {
                    button.disabled = true;
                    button.classList.add('d-none');
                }
                // Give the browser a frame to paint the progress screen before navigation.
                requestAnimationFrame(function() {
                    requestAnimationFrame(function() {
                        form.submit();
                    });
                });
            };

            form.addEventListener('submit', function(event) {
                event.preventDefault();
                submit();
            });
            if (autosubmit) {
                submit();
            }
        },
    };
});
