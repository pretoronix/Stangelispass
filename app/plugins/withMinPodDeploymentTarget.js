// Raises IPHONEOS_DEPLOYMENT_TARGET of every Pods target (incl. resource-bundle
// targets such as lottie, RNCAsyncStorage, RNSVG that declare 12.4-13.4) to a
// minimum. Newer Xcode releases reject deployment targets below 15.0, so these
// bundles fail to build without this. Targets already >= the minimum are untouched.
const { withPodfile } = require('expo/config-plugins');
const { mergeContents } = require('@expo/config-plugins/build/utils/generateCode');

const withMinPodDeploymentTarget = (config, { minVersion = '15.1' } = {}) =>
  withPodfile(config, (cfg) => {
    const snippet = [
      '    installer.pods_project.targets.each do |t|',
      '      t.build_configurations.each do |bc|',
      "        current = bc.build_settings['IPHONEOS_DEPLOYMENT_TARGET']",
      `        if current.nil? || Gem::Version.new(current) < Gem::Version.new('${minVersion}')`,
      `          bc.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '${minVersion}'`,
      '        end',
      '      end',
      '    end',
    ].join('\n');

    cfg.modResults.contents = mergeContents({
      tag: 'with-min-pod-deployment-target',
      src: cfg.modResults.contents,
      newSrc: snippet,
      anchor: /post_install do \|installer\|/,
      offset: 1,
      comment: '#',
    }).contents;
    return cfg;
  });

module.exports = withMinPodDeploymentTarget;
