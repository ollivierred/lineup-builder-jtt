import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'src/**/*', 'functions/**/*', 'firestore.rules.test.ts']
  },
  firebaseRulesPlugin.configs['flat/recommended']
];
