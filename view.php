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

require_once(__DIR__ . '/../../config.php');
require_once(__DIR__ . '/lib.php');

use local_quessor\local\activity_service;
use local_quessor\local\api_client;
use local_quessor\local\native_session;

$cmid = required_param('cmid', PARAM_INT);
$native = optional_param('native', 1, PARAM_BOOL);
[$course, $cm, $context, $instance] = activity_service::load($cmid);
require_login($course, false, $cm);
require_capability('local/quessor:gradeassignments', context_course::instance($course->id));
if (!activity_service::can_grade($cm, $context)) {
    $gradecapability = [
        'assign' => 'mod/assign:grade',
        'quiz' => 'mod/quiz:grade',
        'workshop' => 'mod/workshop:overridegrades',
        'forum' => 'mod/forum:grade',
    ][$cm->modname] ?? 'local/quessor:gradeassignments';
    throw new required_capability_exception($context, $gradecapability, 'nopermissions', '');
}

$PAGE->set_context($context);
$PAGE->set_cm($cm, $course);
$PAGE->set_url(new moodle_url('/local/quessor/view.php', ['cmid' => $cmid, 'native' => $native]));
$PAGE->set_title(get_string('quessor', 'local_quessor') . ': ' . format_string($cm->name));
$PAGE->set_heading(format_string($course->fullname));
$PAGE->set_secondary_active_tab('local_quessor');
// The Moodle activity description is already imported as Quessor's question text.
// Do not render the same long instructions above the native wizard as a duplicate.
$PAGE->activityheader->set_description('');
$action = optional_param('action', '', PARAM_ALPHAEXT);
$explicitlaunch = $action === 'launch' && data_submitted() && confirm_sesskey();
$connectionfailed = false;
if ($explicitlaunch) {
    try {
        if (!activity_service::is_course_activated((int)$course->id)) {
            if (trim((string)$USER->email) === '') {
                throw new moodle_exception('emailrequired', 'local_quessor');
            }
            (new api_client())->activate_course(array_merge(
                \local_quessor\local\bridge::actor_fields(),
                [
                    'moodleCourseId' => (string)$course->id,
                    'courseName' => format_string($course->fullname),
                    'students' => \local_quessor\local\bridge::visible_students($course),
                ],
            ));
            activity_service::activate_course((int)$course->id);
        }
        if (!activity_service::is_connected($cmid)) {
            activity_service::connect($cmid);
        }
    } catch (Throwable $exception) {
        $connectionfailed = true;
        $explicitlaunch = false;
        \core\notification::add(
            get_string('activatecourseerror', 'local_quessor', $exception->getMessage()),
            \core\output\notification::NOTIFY_ERROR,
        );
    }
}
if (!activity_service::is_connected($cmid) || $connectionfailed) {
    $PAGE->requires->js_call_amd('local_quessor/prepare_loading', 'init', [
        'local-quessor-connect-form', 'local-quessor-connect-loading', false,
    ]);
    echo $OUTPUT->header();
    echo html_writer::start_div('local-quessor-connection-shell', ['id' => 'local-quessor-connect-card']);
    echo html_writer::start_div('local-quessor-connection-card');
    echo html_writer::tag('span', 'Q', [
        'class' => 'local-quessor-connection-card__mark', 'aria-hidden' => 'true',
    ]);
    echo html_writer::tag('span', get_string('quessor', 'local_quessor'), [
        'class' => 'local-quessor-connection-card__eyebrow',
    ]);
    echo html_writer::tag('h2', get_string('connectactivitytitle', 'local_quessor'), [
        'class' => 'local-quessor-connection-card__title',
    ]);
    echo html_writer::tag('p', format_string($cm->name), [
        'class' => 'local-quessor-connection-card__course',
    ]);
    echo html_writer::tag('p', get_string('connectactivitydesc', 'local_quessor'), [
        'class' => 'local-quessor-connection-card__description',
    ]);
    echo html_writer::start_tag('form', [
        'id' => 'local-quessor-connect-form',
        'method' => 'post',
        'action' => $PAGE->url,
        'data-loading-hide' => 'local-quessor-connect-card',
    ]);
    echo html_writer::empty_tag('input', ['type' => 'hidden', 'name' => 'sesskey', 'value' => sesskey()]);
    echo html_writer::empty_tag('input', ['type' => 'hidden', 'name' => 'action', 'value' => 'launch']);
    echo html_writer::tag('button', get_string('connectactivitybutton', 'local_quessor'), [
        'type' => 'submit', 'class' => 'btn btn-primary local-quessor-connection-card__button',
    ]);
    echo html_writer::end_tag('form');
    echo html_writer::end_div();
    echo html_writer::end_div();
    echo html_writer::div(
        local_quessor_loading_panel(get_string('preparingactivity', 'local_quessor')),
        'local-quessor-connection-loading d-none',
        ['id' => 'local-quessor-connect-loading'],
    );
    echo $OUTPUT->footer();
    exit;
}

$preparing = $action === 'prepare' && data_submitted();
if ($preparing) {
    require_sesskey();
}
$hascurrentsession = $native && native_session::has_current_session($cmid);
if (!data_submitted() && $action !== 'prepared' && !$hascurrentsession) {
    $PAGE->requires->js_call_amd('local_quessor/prepare_loading', 'init', [
        'local-quessor-activity-prepare', 'local-quessor-activity-loading', true,
    ]);
    echo $OUTPUT->header();
    echo html_writer::tag('h1', format_string($instance->name), ['class' => 'visually-hidden']);
    echo html_writer::div(
        local_quessor_loading_panel(get_string('preparingactivity', 'local_quessor')),
        '',
        ['id' => 'local-quessor-activity-loading'],
    );
    echo html_writer::start_tag('form', [
        'id' => 'local-quessor-activity-prepare',
        'class' => 'local-quessor-preparing-form',
        'method' => 'post', 'action' => $PAGE->url,
    ]);
    echo html_writer::empty_tag('input', ['type' => 'hidden', 'name' => 'action', 'value' => 'prepare']);
    echo html_writer::empty_tag('input', ['type' => 'hidden', 'name' => 'sesskey', 'value' => sesskey()]);
    echo html_writer::tag('button', get_string('preparingcontinue', 'local_quessor'), [
        'type' => 'submit', 'class' => 'btn btn-outline-primary',
    ]);
    echo html_writer::end_tag('form');
    echo $OUTPUT->footer();
    exit;
}

if ($native) {
    $assetversion = (string)(get_config('local_quessor', 'version') ?: '2026082515');
    $PAGE->requires->css(new moodle_url('/local/quessor/native/evaluation-ui.css', ['v' => $assetversion]));
    $PAGE->requires->js(new moodle_url('/local/quessor/native/evaluation-ui.js', ['v' => $assetversion]));
}

$payload = array_merge(
    activity_service::activity_payload($course, $cm, $context, $instance),
    \local_quessor\local\bridge::actor_fields(),
);
if (trim((string)$USER->email) === '') {
    throw new \moodle_exception('emailrequired', 'local_quessor');
}
$payload['students'] = \local_quessor\local\bridge::visible_students($course);

$items = activity_service::submissions($course, $cm, $context, $instance);
$ready = [];
$pendingcount = 0;
$unsupportedcount = 0;
foreach ($items as $item) {
    if ($item['state'] === 'ready') {
        $ready[] = $item;
    } else if ($item['state'] === 'pending') {
        $pendingcount++;
    } else if ($item['state'] === 'unsupported') {
        $unsupportedcount++;
    }
}

$wizardurl = null;
$availablepages = null;
$client = new api_client();
try {
    if ($native) {
        $nativesession = \local_quessor\local\native_session::bootstrap($cmid);
        $wizardurl = 'native';
        $availablepages = isset($nativesession['availablepages'])
            ? local_quessor_format_available_pages($nativesession['availablepages'])
            : null;
    } else {
        $prepared = $client->prepare($payload, activity_service::question_source_files(
            $cm,
            $context,
            (string)($payload['assignmentDescription'] ?? ''),
        ));
        $wizardurl = $prepared['wizardUrl'] ?? null;
        $availablepages = isset($prepared['availablePages'])
            ? local_quessor_format_available_pages($prepared['availablePages'])
            : null;
    }
} catch (Throwable $e) {
    \core\notification::add($e->getMessage(), \core\output\notification::NOTIFY_ERROR);
}

if ($preparing && $wizardurl && $native) {
    redirect(new moodle_url('/local/quessor/view.php', ['cmid' => $cmid, 'native' => $native, 'action' => 'prepared']));
}

$explicitquestionretry = $action === 'retry_question_extraction' && data_submitted() && confirm_sesskey();
if ($explicitquestionretry) {
    try {
        \local_quessor\local\native_session::retry_question_extraction($cmid);
        \core\notification::add(get_string('question_extraction_restarted', 'local_quessor'), \core\output\notification::NOTIFY_SUCCESS);
    } catch (Throwable $e) {
        \core\notification::add($e->getMessage(), \core\output\notification::NOTIFY_ERROR);
    }
    redirect(new moodle_url('/local/quessor/view.php', ['cmid' => $cmid, 'native' => $native]));
}
if ($explicitlaunch && $wizardurl && $ready) {
    try {
        $submissionids = array_column($ready, 'submissionid');
        $existingsubmissions = [];
        if (!empty($submissionids)) {
            [$insql, $inparams] = $DB->get_in_or_equal($submissionids, SQL_PARAMS_NAMED);
            $inparams['cmid'] = $cmid;
            $existingsubmissions = $DB->get_records_select(
                'local_quessor_submission',
                "cmid = :cmid AND submissionid $insql",
                $inparams,
                '',
                'submissionid, id, sourcehash'
            );
        }

        $queuedcount = 0;
        foreach ($ready as $item) {
            $existing = $existingsubmissions[$item['submissionid']] ?? null;
            if (!$existing || $existing->sourcehash !== $item['sourceHash']) {
                $task = new \local_quessor\task\sync_submission();
                $task->set_custom_data(['cmid' => $cmid, 'userid' => (int)$item['userid']]);
                $task->set_userid((int)$USER->id);
                $task->set_attempts_available(10);
                \core\task\manager::queue_adhoc_task($task, true);
                $queuedcount++;
            }
        }
        if ($queuedcount > 0) {
            \core\notification::add(get_string('task_sync_submission', 'local_quessor') . " ({$queuedcount})", \core\output\notification::NOTIFY_SUCCESS);
        }
        if ($native) {
            redirect(new moodle_url('/local/quessor/view.php', ['cmid' => $cmid, 'native' => $native, 'action' => 'prepared']));
        }
    } catch (Throwable $e) {
        \core\notification::add($e->getMessage(), \core\output\notification::NOTIFY_ERROR);
    }
}
if ($explicitlaunch && $wizardurl && $native) {
    redirect(new moodle_url('/local/quessor/view.php', ['cmid' => $cmid, 'native' => $native, 'action' => 'prepared']));
}
if ($wizardurl && !$native) {
    local_quessor_prepare_embed($wizardurl, 'local-quessor-wizard');
}
if (!$wizardurl) {
    $PAGE->requires->js_call_amd('local_quessor/prepare_loading', 'init', [
        'local-quessor-retry-form', 'local-quessor-retry-loading', false,
    ]);
}

echo $OUTPUT->header();
// The native wizard owns the visible page heading. Keep a single accessible
// H1 for Moodle's document outline without rendering a duplicate title.
echo html_writer::tag('h1', format_string($instance->name), ['class' => 'visually-hidden']);
echo html_writer::div(get_string('activitysource', 'local_quessor', get_string('modulename', $cm->modname)), 'alert alert-secondary');

$sourceinfo = (object)[
    'name' => format_string($instance->name),
    'maxscore' => rtrim(rtrim(number_format((float)$payload['maxScore'], 2, '.', ''), '0'), '.'),
    'readycount' => count($ready),
    'studentcount' => count($payload['students']),
    'contextlength' => \core_text::strlen((string)$payload['courseContext']),
];
$criteriakey = trim((string)$payload['rubric']) !== ''
    ? 'datasource_criteria_' . $cm->modname . '_rubric'
    : 'datasource_criteria_' . $cm->modname;
$sourcekeys = [
    ['question', 'datasource_question_' . $cm->modname],
    ['criteria', $criteriakey],
    ['pages', 'datasource_pages_' . $cm->modname],
    ['students', 'datasource_students_description'],
    ['context', 'datasource_context_description'],
];
$sourcecard = [
    'title' => get_string('datasources_title', 'local_quessor'),
    'intro' => get_string('datasources_intro', 'local_quessor'),
    'sources' => [],
];
foreach ($sourcekeys as [$labelkey, $descriptionkey]) {
    $sourcecard['sources'][] = [
        'label' => get_string('datasource_' . $labelkey, 'local_quessor'),
        'description' => get_string($descriptionkey, 'local_quessor', $sourceinfo),
    ];
}
echo $OUTPUT->render_from_template('local_quessor/source_card', $sourcecard);

if ($pendingcount) {
    echo html_writer::div(get_string('conversionpending', 'local_quessor', $pendingcount), 'alert alert-info');
}
if ($unsupportedcount) {
    echo html_writer::div(get_string('conversionunsupported', 'local_quessor', $unsupportedcount), 'alert alert-warning');
}
if (!$ready && $cm->modname === 'quiz') {
    echo html_writer::div(get_string('quiznoreadyresponses', 'local_quessor'), 'alert alert-warning');
}
if ($availablepages !== null) {
    echo html_writer::div(get_string('availablepages', 'local_quessor', $availablepages), 'alert alert-info');
}
if ($wizardurl && $native) {
    local_quessor_render_native_evaluation($cmid, !empty($payload['questionSourceAttached']));
} else if ($wizardurl) {
    local_quessor_render_embed($wizardurl, 'local-quessor-wizard', get_string('quessor', 'local_quessor'));
} else {
    echo html_writer::tag('p', get_string('launchreadygeneric', 'local_quessor', count($ready)));
    echo html_writer::start_tag('form', ['id' => 'local-quessor-retry-form', 'method' => 'post']);
    echo html_writer::empty_tag('input', ['type' => 'hidden', 'name' => 'sesskey', 'value' => sesskey()]);
    echo html_writer::empty_tag('input', ['type' => 'hidden', 'name' => 'action', 'value' => 'launch']);
    echo html_writer::tag('button', get_string('launchwizard', 'local_quessor'), ['type' => 'submit', 'class' => 'btn btn-primary']);
    echo html_writer::end_tag('form');
    echo html_writer::div(
        local_quessor_loading_panel(get_string('preparingactivity', 'local_quessor')),
        'd-none',
        ['id' => 'local-quessor-retry-loading'],
    );
}
echo $OUTPUT->footer();
