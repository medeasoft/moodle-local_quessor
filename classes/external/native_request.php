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
// You should have received a copy of the GNU General Public License
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.
// @copyright 2026 Medeasoft
// @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
// @package local_quessor

namespace local_quessor\external;

defined('MOODLE_INTERNAL') || die();

// Moodle 5.2 no longer loads the legacy global external API aliases implicitly.
// Loading externallib.php also keeps this entry point compatible with Moodle 4.1+.
global $CFG;
require_once($CFG->libdir . '/externallib.php');

use external_api;
use external_function_parameters;
use external_value;
use local_quessor\local\activity_service;
use local_quessor\local\native_session;
use local_quessor\task\sync_submission;

/** External Services entry point for the native evaluation workspace. */
final class native_request extends external_api {
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'cmid' => new external_value(PARAM_INT, 'Course module id'),
            'action' => new external_value(PARAM_ALPHANUMEXT, 'Native action'),
            'method' => new external_value(PARAM_ALPHA, 'Upstream HTTP method', VALUE_DEFAULT, 'GET'),
            'path' => new external_value(PARAM_RAW_TRIMMED, 'Upstream API path', VALUE_DEFAULT, ''),
            'body' => new external_value(PARAM_RAW, 'Upstream JSON body', VALUE_DEFAULT, ''),
            'userid' => new external_value(PARAM_INT, 'Moodle learner user id', VALUE_DEFAULT, 0),
            'ids' => new \external_multiple_structure(
                new external_value(PARAM_TEXT, 'Quessor submission id'),
                'Submission ids to publish',
                VALUE_DEFAULT,
                []
            ),
            'include_feedback' => new external_value(PARAM_BOOL, 'Include feedback when publishing', VALUE_DEFAULT, false),
        ]);
    }

    public static function execute(
        int $cmid,
        string $action,
        string $method = 'GET',
        string $path = '',
        string $body = '',
        int $userid = 0,
        array $ids = [],
        bool $includefeedback = false,
    ): string {
        global $DB;

        self::validate_parameters(self::execute_parameters(), [
            'cmid' => $cmid,
            'action' => $action,
            'method' => $method,
            'path' => $path,
            'body' => $body,
            'userid' => $userid,
            'ids' => $ids,
            'include_feedback' => $includefeedback,
        ]);
        [$course, $cm, $context] = activity_service::load($cmid);
        native_session::require_access($course, $cm, $context);
        if (!activity_service::is_connected($cmid)) {
            throw new \moodle_exception('activitynotconnected', 'local_quessor');
        }

        switch ($action) {
            case 'bootstrap':
                $session = native_session::bootstrap($cmid);
                $instance = $DB->get_record($cm->modname, ['id' => $cm->instance], '*', MUST_EXIST);
                $activityitems = activity_service::submissions($course, $cm, $context, $instance);
                $expectedready = count(array_filter(
                    $activityitems,
                    static fn(array $item): bool => ($item['state'] ?? '') === 'ready',
                ));
                $pendingconversions = count(array_filter(
                    $activityitems,
                    static fn(array $item): bool => ($item['state'] ?? '') === 'pending',
                ));
                $synced = $DB->get_records('local_quessor_submission', ['cmid' => $cmid], '', 'id,submissionid,sourcehash');
                $hashes = [];
                foreach ($synced as $record) {
                    $hashes[(string)$record->submissionid] = (string)$record->sourcehash;
                }
                $missing = array_values(array_filter(
                    $activityitems,
                    static fn(array $item): bool => ($item['state'] ?? '') === 'ready'
                        && ($hashes[(string)$item['submissionid']] ?? null) !== $item['sourceHash'],
                ));
                $remainingready = count($missing);
                $result = [
                    'examId' => $session['examid'],
                    'courseId' => $session['courseid'],
                    'courseName' => format_string($course->fullname),
                    'activityName' => format_string($instance->name),
                    'availablePages' => $session['availablepages'],
                    'instituteName' => $session['institutename'],
                    'questionExtractionPaperId' => $session['questionextractionpaperid'] ?? null,
                    'questionExtractionStatus' => $session['questionextractionstatus'] ?? null,
                    'submissions' => native_session::submission_summary($cmid),
                    'expectedReadySubmissions' => $expectedready,
                    'remainingReadySubmissions' => $remainingready,
                    'pendingSubmissionUserIds' => array_values(array_unique(array_map(
                        static fn(array $item): int => (int)$item['userid'],
                        $missing,
                    ))),
                    'pendingConversions' => $pendingconversions,
                    'syncError' => null,
                ];
                break;
            case 'sync_submission':
                if ($userid <= 0) {
                    throw new \invalid_parameter_exception('A Moodle learner user id is required.');
                }
                // Moodle AJAX requests share the teacher's PHP session lock by default.
                // Release it after access checks so the bounded browser worker pool can
                // prepare independent students concurrently. This action does not write
                // to the Moodle session; its database and upstream API writes are separate.
                \core\session\manager::write_close();
                $task = new sync_submission();
                $task->set_custom_data(['cmid' => $cmid, 'userid' => $userid]);
                $task->execute();
                $result = ['synced' => true];
                break;
            case 'start_evaluation':
                $result = native_session::start_evaluation($cmid);
                break;
            case 'refresh_grades':
                $result = native_session::refresh_submission_statuses($cmid);
                break;
            case 'publish_grades':
                $result = native_session::publish_grades($cmid, array_map('strval', $ids), $includefeedback);
                break;
            case 'proxy':
                if (!in_array(strtoupper($method), ['GET', 'POST', 'PUT', 'DELETE'], true)) {
                    throw new \invalid_parameter_exception('Unsupported Quessor API method.');
                }
                if ($path === '' || str_contains($path, '://')) {
                    throw new \invalid_parameter_exception('Invalid Quessor API path.');
                }
                $result = native_session::proxy($cmid, strtoupper($method), $path, $body === '' ? null : $body);
                break;
            default:
                throw new \invalid_parameter_exception('Unsupported Quessor native action.');
        }

        return json_encode(['data' => $result, 'statusCode' => 200], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }

    public static function execute_returns(): external_value {
        return new external_value(PARAM_RAW, 'JSON encoded native response');
    }
}
