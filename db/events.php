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
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.
// @copyright 2026 Medeasoft
// @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
// @package local_quessor

defined('MOODLE_INTERNAL') || die();

$observers = [
    [
        'eventname' => '\\mod_assign\\event\\assessable_submitted',
        'callback' => '\\local_quessor\\observer::assignment_submitted',
        'priority' => 9999,
    ],
    [
        'eventname' => '\\mod_quiz\\event\\attempt_submitted',
        'callback' => '\\local_quessor\\observer::quiz_submitted',
        'priority' => 9999,
    ],
    [
        'eventname' => '\\mod_workshop\\event\\submission_created',
        'callback' => '\\local_quessor\\observer::workshop_changed',
        'priority' => 9999,
    ],
    [
        'eventname' => '\\mod_workshop\\event\\submission_updated',
        'callback' => '\\local_quessor\\observer::workshop_changed',
        'priority' => 9999,
    ],
    [
        'eventname' => '\\mod_forum\\event\\post_created',
        'callback' => '\\local_quessor\\observer::forum_changed',
        'priority' => 9999,
    ],
    [
        'eventname' => '\\mod_forum\\event\\post_updated',
        'callback' => '\\local_quessor\\observer::forum_changed',
        'priority' => 9999,
    ],
];
