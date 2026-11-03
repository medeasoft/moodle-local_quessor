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

defined('MOODLE_INTERNAL') || die();

function xmldb_local_quessor_install(): void {
    // Only site metadata is registered here. Course and learner data wait for
    // a teacher to open that course's Quessor page.
    try {
        (new \local_quessor\local\api_client())->register_site();
    } catch (\Throwable $e) {
        // A temporary API or Moodle setup failure must not break installation.
        // The scheduled registration task will retry once cron is available.
        debugging('Quessor institution registration will retry: ' . $e->getMessage(), DEBUG_DEVELOPER);
    }
}
