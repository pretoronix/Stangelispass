// Silences iOS build warnings that come from third-party code and the toolchain,
// so warnings from our own native code stay visible in Xcode.
//
// - Pods: inhibit all ObjC/C and Swift warnings (they are vendor code we don't edit).
// - "umbrella header for module 'React' does not include header ..." (thousands per
//   build, from the React-Core-prebuilt XCFramework): -Wno-incomplete-umbrella for
//   the Pods targets and the app target.
// - "pointer is missing a nullability type specifier" from Expo/RNScreens public
//   headers, reported while compiling the app target (pod inhibit doesn't reach it):
//   -Wno-nullability-completeness for the app target.
// - "'Foo.o' has no symbols" from libtool for pod static libraries whose files only
//   hold categories/inline code: -no_warning_for_no_symbols.
// - "Run script build phase '...' will be run during every build because it does not
//   specify any outputs": these phases (Expo config, RN/Hermes replace scripts, JS
//   bundling) are meant to run every build, so mark them alwaysOutOfDate.
const { withPodfile, withXcodeProject } = require('expo/config-plugins');
const { mergeContents } = require('@expo/config-plugins/build/utils/generateCode');

const UMBRELLA_FLAG = '-Wno-incomplete-umbrella';
const APP_C_FLAGS = `${UMBRELLA_FLAG} -Wno-nullability-completeness`;
const APP_SWIFT_FLAGS = `-Xcc ${UMBRELLA_FLAG} -Xcc -Wno-nullability-completeness`;

const PODFILE_TOP = 'inhibit_all_warnings!';

const PODFILE_POST_INSTALL = [
  '    installer.pods_project.targets.each do |t|',
  '      t.build_configurations.each do |bc|',
  "        bc.build_settings['GCC_WARN_INHIBIT_ALL_WARNINGS'] = 'YES'",
  "        bc.build_settings['SWIFT_SUPPRESS_WARNINGS'] = 'YES'",
  "        { 'OTHER_CFLAGS' => '" + UMBRELLA_FLAG + "', 'OTHER_SWIFT_FLAGS' => '-Xcc " + UMBRELLA_FLAG + "', 'OTHER_LIBTOOLFLAGS' => '-no_warning_for_no_symbols' }.each do |key, flag|",
  "          current = bc.build_settings[key] || '$(inherited)'",
  "          current = current.join(' ') if current.is_a?(Array)",
  '          bc.build_settings[key] = "#{current} #{flag}" unless current.include?(flag)',
  '        end',
  '      end',
  '      t.shell_script_build_phases.each do |phase|',
  '        if (phase.output_paths || []).empty? && (phase.output_file_list_paths || []).empty?',
  "          phase.always_out_of_date = '1'",
  '        end',
  '      end',
  '    end',
].join('\n');

const withQuietPods = (config) =>
  withPodfile(config, (cfg) => {
    let contents = cfg.modResults.contents;
    contents = mergeContents({
      tag: 'with-quiet-ios-build-inhibit',
      src: contents,
      newSrc: PODFILE_TOP,
      anchor: /^platform :ios/m,
      offset: 1,
      comment: '#',
    }).contents;
    contents = mergeContents({
      tag: 'with-quiet-ios-build-post-install',
      src: contents,
      newSrc: PODFILE_POST_INSTALL,
      anchor: /post_install do \|installer\|/,
      offset: 1,
      comment: '#',
    }).contents;
    cfg.modResults.contents = contents;
    return cfg;
  });

const appendFlag = (value, flag) => {
  if (value === undefined || value === null || value === '') {
    return `"$(inherited) ${flag}"`;
  }
  if (Array.isArray(value)) {
    return value.some((v) => String(v).includes(flag)) ? value : [...value, `"${flag}"`];
  }
  const raw = String(value).replace(/^"|"$/g, '');
  return raw.includes(flag) ? value : `"${raw} ${flag}"`;
};

const withQuietAppTarget = (config) =>
  withXcodeProject(config, (cfg) => {
    const project = cfg.modResults;
    const objects = project.hash.project.objects;

    // App target build settings (skip Pods aggregate xcconfig-only entries).
    const configs = objects.XCBuildConfiguration || {};
    for (const [key, bc] of Object.entries(configs)) {
      if (key.endsWith('_comment') || !bc.buildSettings) continue;
      if (!bc.buildSettings.PRODUCT_NAME) continue; // project-level configs
      bc.buildSettings.OTHER_CFLAGS = appendFlag(bc.buildSettings.OTHER_CFLAGS, APP_C_FLAGS);
      bc.buildSettings.OTHER_SWIFT_FLAGS = appendFlag(
        bc.buildSettings.OTHER_SWIFT_FLAGS,
        APP_SWIFT_FLAGS,
      );
    }

    // Script phases without declared outputs run every build on purpose.
    const phases = objects.PBXShellScriptBuildPhase || {};
    for (const [key, phase] of Object.entries(phases)) {
      if (key.endsWith('_comment') || typeof phase !== 'object') continue;
      const outputs = phase.outputPaths || [];
      const outputLists = phase.outputFileListPaths || [];
      if (outputs.length === 0 && outputLists.length === 0) {
        phase.alwaysOutOfDate = 1;
      }
    }
    return cfg;
  });

const withQuietIosBuild = (config) => withQuietAppTarget(withQuietPods(config));

module.exports = withQuietIosBuild;
