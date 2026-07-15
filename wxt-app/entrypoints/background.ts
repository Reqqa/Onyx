import { browser } from 'wxt/browser';
import { defineBackground } from '#imports';
import { runLocalClassification } from '../utils/classifier';

export default defineBackground(() => {

  console.log('[Onyx] Service worker registered.');

  browser.runtime.onMessage.addListener(
    (message, sender, sendResponse) => {

      if (message.type === 'PROCESS_PAYLOAD') {

        console.log(
          '[Onyx Background] Payload received – calling classifier...'
        );


        runLocalClassification(
          message.text,
          'STANDARD'
        )
        .then((result) => {

          sendResponse({
            success: true,

            // keep the old content.js contract
            entities: result.entities,

            // expose new MVP intelligence
            riskScore: result.riskScore,
            recommendation: result.recommendation,
            summary: result.summary
          });

        })
        .catch((err) => {

          console.error(
            '[Onyx Background] Classification error:',
            err
          );


          sendResponse({
            success:false,
            error:
              err instanceof Error
              ? err.message
              : String(err)
          });

        });


        return true;
      }

    }
  );

});
