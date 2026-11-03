<?php
// This file is part of Moodle - http://moodle.org/.
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Moodle is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License along with Moodle. If not, see <http://www.gnu.org/licenses/>.
// @copyright 2026 Medeasoft
// @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
// @package local_quessor

namespace local_quessor\task;

defined('MOODLE_INTERNAL') || die();

class register_site extends \core\task\scheduled_task {
    public function get_name(): string {
        return get_string('task_register_site', 'local_quessor');
    }

    public function execute(): void {
        try {
            // register_site() is idempotent and refreshes compatibility metadata
            // only when Moodle/plugin version or the optional country changes.
            (new \local_quessor\local\api_client())->register_site();
        } catch (\Throwable $e) {
            debugging('Quessor institution registration failed: ' . $e->getMessage(), DEBUG_DEVELOPER);
        }
    }
}
