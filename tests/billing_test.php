<?php
// This file is part of Moodle - http://moodle.org/.
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// @copyright 2026 Medeasoft
// @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later

namespace local_quessor;

defined('MOODLE_INTERNAL') || die();

use advanced_testcase;
use local_quessor\local\billing;

/** Tests the Moodle SSO destinations used by billing actions.
 *
 * @package local_quessor
 */
final class billing_test extends advanced_testcase {
    public function test_billing_destinations_open_as_full_quessor_pages(): void {
        $this->assertSame('/app/my-institutes/buy-credits', billing::redirect_path(billing::DEST_CREDITS));
        $this->assertSame('/app/my-institutes/subscribe', billing::redirect_path(billing::DEST_SUBSCRIBE));
        $this->assertStringNotContainsString('embed=', billing::redirect_path(billing::DEST_CREDITS));
        $this->assertStringNotContainsString('embed=', billing::redirect_path(billing::DEST_SUBSCRIBE));
    }
}
